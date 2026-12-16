import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowReactive, watch } from 'vue'
import { pocSessionStorage, pocStorageEventKey } from '@/services/pocStorage'
import {
  createMarketingExpertPocTask, executeMarketingExpertPocRequest, isMarketingExpertPocStatusQuery,
  readMarketingExpertPocTurns, writeMarketingExpertPocTurns,
  type MarketingExpertPocProgress, type MarketingExpertPocTask, type MarketingExpertPocTurn
} from '@/services/marketingExpertPocTasks'

type Turn = MarketingExpertPocTurn
type Run = Pick<Turn, 'id' | 'threadId' | 'request' | 'contextTurnId'> & { controller: AbortController }
type Queued = { queueId: string; userMsg: string; contextTurnId?: string }
const sessionKey = 'marketing-expert-session:v1'

function readStringMap(value: unknown) {
  const pairs = value && typeof value === 'object' ? Object.entries(value) : []
  return new Map<string, string>(pairs.filter(([, item]) => typeof item === 'string'))
}

function restoreSession() {
  try {
    const stored = JSON.parse(pocSessionStorage.getItem(sessionKey) || '{}')
    return {
      thread: typeof stored?.thread === 'string' ? stored.thread : '',
      drafts: readStringMap(stored?.drafts), anchors: readStringMap(stored?.anchors)
    }
  } catch {
    return { thread: '', drafts: new Map<string, string>(), anchors: new Map<string, string>() }
  }
}

// Jobs and unsent input belong to a conversation. The visible panel only chooses
// which conversation to display; switching views never cancels a different run.
export function useMarketingExpertChat(tasks: () => MarketingExpertPocTask[], refreshTasks: () => void) {
  const saved = restoreSession()
  const turns = ref(readMarketingExpertPocTurns())
  const threadId = ref<string>(saved.thread || turns.value[turns.value.length - 1]?.threadId || crypto.randomUUID())
  const thread = computed(() => turns.value.filter(turn => turn.threadId === threadId.value))
  const drafts = reactive(saved.drafts)
  // A user may return to an earlier plan in a chat containing several activities.
  const anchors = reactive(saved.anchors)
  const contextTurnId = computed({
    get: () => anchors.get(threadId.value) || '',
    set: (id: string) => {
      if (id) anchors.set(threadId.value, id)
      else anchors.delete(threadId.value)
    }
  })
  const queues = reactive(new Map<string, Queued[]>())
  const runs = shallowReactive(new Map<string, Run>())
  const progress = shallowReactive(new Map<string, MarketingExpertPocProgress>())
  const activeRun = computed(() => runs.get(threadId.value))
  const liveProgress = computed(() => progress.get(threadId.value))
  const queue = computed(() => queues.get(threadId.value) ?? [])
  const draft = computed(() => drafts.get(threadId.value) ?? '')
  const storageWarning = ref('')

  function setDraft(text: string, id = threadId.value) {
    if (text) drafts.set(id, text)
    else drafts.delete(id)
  }
  watch([threadId, drafts, anchors], () => {
    try {
      pocSessionStorage.setItem(sessionKey, JSON.stringify({
        thread: threadId.value, drafts: Object.fromEntries(drafts), anchors: Object.fromEntries(anchors)
      }))
    } catch {
      storageWarning.value = '浏览器没有保存草稿。请在刷新前复制输入内容。'
    }
  }, { flush: 'sync' })

  const history = computed(() => {
    const grouped = new Map<string, { id: string; title: string; preview: string; count: number; updatedAt?: string }>()
    for (const turn of turns.value) {
      const prior = grouped.get(turn.threadId)
      grouped.delete(turn.threadId)
      grouped.set(turn.threadId, {
        id: turn.threadId, title: prior?.title || turn.request, preview: turn.title,
        count: (prior?.count ?? 0) + 1, updatedAt: turn.updatedAt
      })
    }
    for (const [id, text] of drafts) {
      const item = grouped.get(id)
      if (item) item.preview = '草稿 · ' + text
      else grouped.set(id, { id, title: text, preview: '未发送的草稿', count: 0 })
    }
    for (const [id, run] of runs) {
      const prior = grouped.get(id)
      grouped.delete(id)
      grouped.set(id, { id, title: prior?.title || run.request, preview: '正在处理 · ' + run.request, count: prior?.count ?? 0 })
    }
    return [...grouped.values()].reverse()
  })

  function saveReply(run: Run, reply: Omit<Turn, 'id' | 'threadId' | 'request'>) {
    const turn = {
      id: run.id, threadId: run.threadId, request: run.request, contextTurnId: run.contextTurnId,
      ...reply, updatedAt: new Date().toISOString()
    }
    // A receipt can arrive in another tab while this one has a pending response.
    const updated = [...readMarketingExpertPocTurns(), turn]
    try {
      writeMarketingExpertPocTurns(updated)
      turns.value = updated
    } catch {
      turns.value = [...turns.value, turn]
      storageWarning.value = '本次对话未能保存。请检查浏览器存储空间。'
    }
  }

  function statusTarget(run: Run, previous?: Turn) {
    if (/未完任务|所有任务|全部任务|已归档任务/.test(run.request)) return
    const topic = /学生|首购|首单|寒促/.test(run.request) ? '学生' : /会员|到期/.test(run.request) ? '会员' : ''
    const candidates = tasks().filter(task => !topic || task.title.includes(topic) || (topic === '学生' && !!task.campaign))
    const target = previous?.taskId || previous?.statusTaskId
    const number = run.request.match(/PLAN-[a-z0-9-]+/i)?.[0].toUpperCase()
    if (/PLAN-/i.test(run.request)) return number ? tasks().find(task => task.campaign?.number === number)?.id : undefined
    const code = run.request.match(/MKT-[a-z0-9-]+/i)?.[0].toLowerCase()
    if (/MKT-/i.test(run.request) && !code) return
    if (!code && target && candidates.some(item => item.id === target)) return target
    const matching = code ? tasks().filter(task => task.id.toLowerCase().startsWith(code)) : candidates
    return matching.length === 1 ? matching[0].id : undefined
  }

  async function execute(run: Run, previous?: Turn) {
    const id = run.threadId
    try {
      const target = statusTarget(run, previous)
      const selectedTask = previous?.taskId || previous?.statusTaskId || /(?:PLAN|MKT)-/i.test(run.request)
        ? tasks().find(item => item.id === target) : undefined
      const result = await executeMarketingExpertPocRequest(run.request, {
        selectedTask,
        signal: run.controller.signal,
        previousTurn: previous,
        onProgress(value) {
          if (runs.get(id) === run) progress.set(id, value)
        }
      })
      if (runs.get(id) !== run) return
      const task = result.kind === 'draft' ? createMarketingExpertPocTask(run.request, undefined, previous) : undefined
      const statusTaskId = result.kind === 'insight' && (result.scenario === 'campaign-answer' || isMarketingExpertPocStatusQuery(run.request)) ? target : undefined
      if (result.title === '查看营销任务' && !statusTaskId) {
        if (/(?:MKT|PLAN)-/i.test(run.request)) result.summary = '未能匹配到唯一的任务。请核对编号，或从「未完任务」中选择。'
        else if (/已归档任务/.test(run.request)) result.summary = '可以在「已归档」中查看已确认的复盘报告。'
        else if (!tasks().length) result.summary = '你还没有未完任务。起草活动方案后，可以在这里跟进审批和投放。'
        else result.summary = '请从「未完任务」中选择要查看的活动。'
      }
      saveReply(run, { ...result, taskId: task?.id, statusTaskId })
      if (task) refreshTasks()
    } catch {
      if (runs.get(id) !== run) return
      saveReply(run, {
        title: '执行失败', summary: '请检查浏览器存储空间，或修改需求后重试。',
        kind: 'failed', actions: progress.get(id)?.completed ?? []
      })
    } finally {
      if (runs.get(id) === run) finish(id)
    }
  }

  function start(id: string, request: string, contextTurnId?: string) {
    const prior = turns.value.filter(turn => turn.threadId === id)
    const last = prior[prior.length - 1]
    const parent = contextTurnId ? prior.find(t => t.id === contextTurnId) : last
    const previous = parent?.statusTaskId ? prior.find(t => t.taskId === parent.statusTaskId) || parent : parent
    const run = { id: crypto.randomUUID(), threadId: id, request, contextTurnId: previous?.id, controller: new AbortController() }
    runs.set(id, run)
    void execute(run, previous)
  }

  function finish(id: string) {
    runs.delete(id)
    progress.delete(id)
    const next = queues.get(id)?.shift()
    if (next) start(id, next.userMsg, next.contextTurnId)
  }

  function submit(text: string, contextTurnId?: string) {
    const id = threadId.value
    const request = text.trim()
    if (!request) return
    setDraft('')
    if (runs.has(id)) {
      const item = { queueId: crypto.randomUUID(), userMsg: request, contextTurnId }
      queues.set(id, [...(queues.get(id) ?? []), item])
    } else start(id, request, contextTurnId)
  }

  function recall(queueId: string) {
    const index = queue.value.findIndex(item => item.queueId === queueId)
    if (index < 0) return
    const [item] = queue.value.splice(index, 1)
    if (item.contextTurnId) contextTurnId.value = item.contextTurnId
    setDraft([item.userMsg, draft.value].filter(Boolean).join('\n'))
  }

  function stop(id = threadId.value, leaving = false) {
    const run = runs.get(id)
    if (!run) return
    run.controller.abort()
    const waiting = queues.get(id) ?? []
    const reason = leaving ? '页面已关闭，任务中断。' : '已停止本次回答。'
    saveReply(run, {
      title: '已停止', kind: 'stopped', actions: progress.get(id)?.completed ?? [],
      summary: reason + (waiting.length ? '排队的追问已放回输入框。' : '你可以修改需求后重新发送。')
    })
    // The queued follow-ups depended on this answer. Let the user review them before resending.
    if (waiting.length) {
      if (waiting[0].contextTurnId) anchors.set(id, waiting[0].contextTurnId)
      setDraft([...waiting.map(entry => entry.userMsg), drafts.get(id)].filter(Boolean).join('\n'), id)
      queues.delete(id)
    }
    finish(id)
  }

  function shutdown() {
    for (const id of runs.keys()) stop(id, true)
  }
  function syncStorage(event: StorageEvent) {
    const key = pocStorageEventKey(event.key)
    if (key === null || key === 'marketing-expert-turns:v1') turns.value = readMarketingExpertPocTurns()
    if (key === null || key === 'marketing-expert-tasks:v1') refreshTasks()
  }
  onMounted(() => {
    window.addEventListener('pagehide', shutdown)
    window.addEventListener('storage', syncStorage)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', shutdown)
    window.removeEventListener('storage', syncStorage)
    shutdown()
  })

  return { turns, threadId, thread, contextTurnId, activeRun, liveProgress, queue, draft, setDraft, history, submit, stop, recall, storageWarning }
}
