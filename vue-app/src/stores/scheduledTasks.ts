import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { isPocWorkbench } from '@/config/runtimeMode'
import { useAppStore } from './app'
import { advanceTasks, readTasks, type ScheduledTask } from '@/services/scheduledTasks'
import type { ScheduleDraft } from '@/services/scheduleSetup'
import { respondToSchedule, type ScheduleReply, type PendingCancellation } from '@/services/scheduleConversation'

export const useScheduledTasksStore = defineStore('scheduledTasks', () => {
  const app = useAppStore()
  const scope = computed(() => app.user ? `${isPocWorkbench ? 'poc' : 'workbench'}:${app.user}` : '')
  const key = computed(() => 'leai_scheduled_tasks_v1:' + scope.value)
  const tasks = ref<ScheduledTask[]>([])
  const error = ref('')
  const setup = ref<ScheduleDraft>()
  let pending: PendingCancellation | undefined
  let justCreated: Pick<ScheduledTask, 'id' | 'createdAt'> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let active = false

  function scheduleNext() {
    clearTimeout(timer)
    const next = Math.min(...tasks.value.map(task => task.nextAt ?? Infinity))
    if (!active || !Number.isFinite(next) || error.value) return
    timer = setTimeout(refresh, Math.max(0, Math.min(next - Date.now(), 2147483647)))
  }

  // Re-read the account's current data before every write. Never report success on a failed write.
  function update(text = ''): ScheduleReply | null {
    if (!scope.value) return null
    const now = Date.now()
    const draft = setup.value
    const previous = pending
    const last = justCreated
    if (text) resetDialogue()
    try {
      const raw = localStorage.getItem(key.value)
      const list = readTasks(raw, now)
      const due = advanceTasks(list, now)
      const refersToLast = /^(?:请|帮我|麻烦|我想|我要)*(?:取消|停用|停止|撤销)(?:刚才|刚刚|这个|这项|上一个|刚)(?:创建|设置|添加)?(?:的|那个|这项)?(?:定时)?任务[。！!\s]*$/.test(text)
      const current = last && list.find(t => t.id === last.id && t.createdAt === last.createdAt)
      const command = refersToLast && current ? (text.includes('停用') ? '停用 ' : '取消 ') + current.id : text
      const reply = text ? respondToSchedule(list, command, now, previous, draft) : null
      if (raw === null || due || reply?.changed) localStorage.setItem(key.value, JSON.stringify(list))
      if (reply?.setup) setup.value = reply.setup
      if (reply?.pending) pending = reply.pending
      if (reply?.createdId) justCreated = { id: reply.createdId, createdAt: now }
      tasks.value = list
      error.value = ''
      scheduleNext()
      return reply
    } catch {
      error.value = '无法读取或保存定时任务，请检查浏览器的本地存储后重试。'
      clearTimeout(timer)
      return text && (previous || draft || /确认创建|定时|每天|每周|每月|工作日|提醒|取消|停用|结果|记录|[Tt]\d{3,}|分钟后/.test(text))
        ? { text: error.value } : null
    }
  }
  function resetDialogue() {
    setup.value = undefined
    pending = undefined
    justCreated = undefined
  }
  function refresh() { update() }
  function onStorage(event: StorageEvent) {
    if (event.key === key.value || !event.key) refresh()
  }
  function start() {
    if (active) return
    active = true
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', refresh)
    refresh()
  }
  function stop() {
    active = false
    clearTimeout(timer)
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('focus', refresh)
    resetDialogue()
  }
  watch(scope, () => {
    clearTimeout(timer)
    resetDialogue()
    tasks.value = []
    error.value = ''
    if (active) refresh()
  }, { flush: 'sync' })

  return { scope, tasks, error, setup, refresh, start, stop, resetDialogue, respond: update }
})
