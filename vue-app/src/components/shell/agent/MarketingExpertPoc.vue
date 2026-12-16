<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import AgentConversationStates from '@/components/agent/AgentConversationStates.vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import marketingExpertAvatar from '@/assets/marketing-expert-avatar.jpg'
import SectionHeader from '@/components/content/SectionHeader.vue'
import SectionCard from '@/components/content/SectionCard.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'

import MarketingCampaignDetail from './MarketingCampaignDetail.vue'
import MarketingAudienceInsight from './MarketingAudienceInsight.vue'
import { campaignExample, type CampaignAction } from '@/services/marketingCampaignLifecycle'
import type { CampaignPlan } from '@/services/marketingCampaignPlan'
import { useMarketingExpertChat } from '@/composables/useMarketingExpertChat'
import type { MarketingExpertPocTask, MarketingExpertPocTurn } from '@/services/marketingExpertPocTasks'

const props = defineProps<{ tasks: MarketingExpertPocTask[]; visible: boolean }>()
const emit = defineEmits<{
  'tasks-changed': []
  'focus-input': []
  submit: [id: string, version: string]
  start: [id: string, version: string]
  campaign: [id: string, action: CampaignAction, version: string, payload?: CampaignPlan | string]
  exit: []
}>()

const states = {
  draft: { label: '待提交审批', tone: 'neutral', action: '核对方案' },
  pending: { label: '审批中', tone: 'warning', action: '查看审批进度' },
  final: { label: '待终审', tone: 'warning', action: '查看审批进度' },
  rejected: { label: '已驳回，待修改', tone: 'danger', action: '查看驳回意见' },
  observing: { label: '投放中', tone: 'primary', action: '查看数据看板' },
  review: { label: '待复盘', tone: 'warning', action: '确认复盘' },
  archived: { label: '已归档', tone: 'success', action: '查看复盘' },
  approved: { label: '审批通过，待启动', tone: 'success', action: '继续办理' },
  running: { label: '执行中（模拟）', tone: 'primary', action: '查看执行' }
} as const

const exampleRequests = [
  { key: 'opportunity', label: '查看首购机会', request: '看看本财年已认证但未购买的学生有多少，分析首购机会' },
  { key: 'first-purchase', label: '起草学生寒促方案', request: campaignExample },
  { key: 'coupon', label: '策划会员券到期提醒', request: '给已领券未核销的会员拟一份到期提醒方案' }
] as const
const {
  turns, threadId, thread, contextTurnId, activeRun, liveProgress, draft, setDraft, queue, history,
  submit, stop, recall, storageWarning
} = useMarketingExpertChat(() => props.tasks, () => emit('tasks-changed'))
const lastTurn = computed(() => thread.value[thread.value.length - 1])
const taskListOpen = ref(false)
const showArchive = ref(false)
const openTasks = computed(() => props.tasks.filter(item => item.status !== 'archived'))
const archivedCount = computed(() => props.tasks.length - openTasks.value.length)
const anchoredTurn = computed(() => thread.value.find(item => item.id === contextTurnId.value))
const followLatest = ref(true)
const selectedId = ref('')
const viewport = ref<HTMLElement>()
const taskDetail = ref<HTMLElement>()
const dialog = ref<HTMLDialogElement>()
const confirming = ref<{ id: string; version: string } | null>(null)
const task = computed(() => props.tasks.find(item => item.id === selectedId.value))
const tasksById = computed(() => new Map(props.tasks.map(item => [item.id, item])))
const currentTask = computed(() => tasksById.value.get(anchoredTurn.value?.taskId ?? ''))
const progressExpanded = ref(true)
const isRunning = computed(() => Boolean(activeRun.value))
const threadEntries = computed(() => {
  const entries = thread.value.map(turn => ({
    id: turn.id,
    request: turn.request,
    reply: turn as MarketingExpertPocTurn | undefined,
    linkedTask: tasksById.value.get(turn.taskId || turn.statusTaskId || '')
  }))
  const run = activeRun.value
  if (run?.threadId === threadId.value) {
    entries.push({ id: run.id, request: run.request, reply: undefined, linkedTask: undefined })
  }
  return entries
})
const liveItems = computed(() => {
  const progress = liveProgress.value
  if (!progress) return []
  const items = progress.completed.map((action, index) => ({
    id: 'skill-' + index, title: action.label, kind: 'tool_result', status: 'done'
  }))
  if (progress.current) {
    items.push({
      id: 'skill-' + items.length,
      title: '正在调用 Skill · ' + progress.current.label,
      kind: 'tool_call',
      status: 'running'
    })
  } else if (progress.phase === 'planning' || progress.phase === 'finalizing') {
    const planning = progress.phase === 'planning'
    items.push({
      id: progress.phase,
      title: planning ? '正在理解任务' : '正在整理结果',
      kind: planning ? 'thinking' : 'streaming',
      status: 'running'
    })
  }
  return items
})
const taskReplies = {
  draft: '方案还没有提交审批。请先核对人群、权益、渠道和预算。',
  pending: '已提交审批。你可以先离开，审批通过后从「未完任务」继续办理。',
  final: '项目负责人已通过初审，正在等待营销负责人终审。终审通过后仍需手动启动。',
  rejected: '审批已驳回。请在原任务里查看意见、修改方案并重新提交。',
  observing: '已放量。第 14 天模拟回流显示，触达成功率为 93.7%，点击率为 8.9%，投诉率为 0.12%。',
  review: '活动已结束。请核对目标达成情况、三档券的核销表现和复盘结论。',
  archived: '活动复盘已归档，可随时查看这次的投放效果和改进建议。',
  approved: '审批已通过，还没有投放。请核对已审方案后再启动。',
  running: '模拟投放已启动。'
}
function describeTurn(reply: MarketingExpertPocTurn, linked?: MarketingExpertPocTask) {
  if (reply.scenario === 'campaign-answer' || !linked || (linked.status === 'draft' && !reply.statusTaskId)) return reply.summary
  if (linked.campaign) {
    if (linked.status === 'pending') return '已提交项目负责人初审。你可以先离开，终审通过后从「未完任务」继续办理。'
    if (linked.status === 'rejected') return '审批已驳回。' + linked.campaign.rejection + ' 请修改原方案后重新提交。'
    if (linked.status === 'running') return '首批 738 人已启动灰度投放，送达率和投诉率达标后可确认放量。'
    if (reply.statusTaskId && /修改|调整|编辑|文案/.test(reply.request)) {
      return linked.status === 'draft' ? '点「核对方案」，再选「修改方案」编辑文案或活动设置。' : '已提交的版本不能直接修改。' + taskReplies[linked.status]
    }
  }
  return taskReplies[linked.status]
}
const orderedTasks = computed(() => props.tasks.filter(item => showArchive.value === (item.status === 'archived')).sort((a, b) =>
  Number(b.status === 'approved') - Number(a.status === 'approved') || Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
))
const readyCount = computed(() => props.tasks.filter(item => item.status === 'approved').length)
const planReviewed = computed(() => task.value?.status === 'approved' || task.value?.status === 'running')
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
})


function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : timeFormat.format(date)
}

function trackScroll() {
  const view = viewport.value
  if (!view || taskListOpen.value || task.value || !props.visible) return
  followLatest.value = view.scrollHeight - view.scrollTop - view.clientHeight < 76
}

async function focusLatest() {
  followLatest.value = true
  await nextTick()
  if (props.visible && !task.value && !taskListOpen.value) viewport.value?.scrollTo({ top: viewport.value.scrollHeight })
}

watch([liveProgress, () => thread.value.length], () => {
  if (followLatest.value) void focusLatest()
})
watch(() => props.visible, visible => {
  if (!visible) {
    dialog.value?.close()
    taskListOpen.value = false
    selectedId.value = ''
  } else if (!taskListOpen.value) void focusLatest()
})

watch([() => task.value?.status, () => task.value?.planVersion], () => {
  if (task.value?.campaign && !taskListOpen.value) void nextTick(() => viewport.value?.scrollTo({ top: 0 }))
})

function changeCampaign(id: string, action: CampaignAction, version: string, payload?: CampaignPlan | string) {
  emit('campaign', id, action, version, payload)
}

function openTask(id: string) {
  const savedTurn = turns.value.find(turn => turn.taskId === id)
  threadId.value = savedTurn?.threadId || 'task-' + id
  contextTurnId.value = savedTurn?.id || ''
  selectedId.value = id
  taskListOpen.value = false
  void nextTick(() => {
    viewport.value?.scrollTo({ top: 0 })
    taskDetail.value?.focus({ preventScroll: true })
  })
}

function closeTask() {
  selectedId.value = ''
  taskListOpen.value = false
  const anchor = anchoredTurn.value
  if (!anchor || anchor.id === lastTurn.value?.id) {
    void focusLatest()
  } else {
    void nextTick(() => {
      viewport.value?.querySelector('[data-turn-id="' + CSS.escape(anchor.id) + '"]')?.scrollIntoView({ block: 'nearest' })
    })
  }
  emit('focus-input')
}

function showTasks(archived = false) {
  showArchive.value = archived
  emit('tasks-changed')
  taskListOpen.value = true
  void nextTick(() => {
    viewport.value?.scrollTo({ top: 0 })
    viewport.value?.focus({ preventScroll: true })
  })
}

function toggleTasks() {
  if (!taskListOpen.value) return showTasks()
  taskListOpen.value = false
  if (task.value) void nextTick(() => taskDetail.value?.focus({ preventScroll: true }))
  else void focusLatest()
}

function restoreThread(id: string) {
  threadId.value = id
  selectedId.value = ''
  taskListOpen.value = false
  void focusLatest()
  emit('focus-input')
}

function newConversation() {
  restoreThread(crypto.randomUUID())
}

const replacedDraft = ref<{ text: string; context: string }>()
watch([threadId, selectedId], () => { replacedDraft.value = undefined })
watch(draft, text => { if (!text) replacedDraft.value = undefined })

function restoreDraft() {
  const previous = replacedDraft.value
  if (!previous) return
  contextTurnId.value = previous.context
  setDraft(previous.text)
  replacedDraft.value = undefined
  emit('focus-input')
}

function fillRequest(text: string, context = '') {
  if (draft.value && draft.value !== text && !exampleRequests.some(item => item.request === draft.value)) {
    replacedDraft.value = { text: draft.value, context: contextTurnId.value }
  }
  contextTurnId.value = context
  setDraft(text)
  emit('focus-input')
}

function chooseSuggestion(turn: MarketingExpertPocTurn, text: string) {
  // A yes/no decision answers this question immediately. Examples stay editable.
  if (turn.clarification && turn.clarification !== 'audience' && !draft.value) {
    fillRequest(text, turn.id)
    sendRequest()
    return
  }
  fillRequest(text, turn.id)
}

function retry(turn: MarketingExpertPocTurn) {
  fillRequest(turn.request, turn.contextTurnId)
}

function sendRequest() {
  if (!draft.value.trim()) return
  const context = anchoredTurn.value
  selectedId.value = ''
  taskListOpen.value = false
  progressExpanded.value = true
  submit(draft.value, context?.id)
  contextTurnId.value = ''
  void focusLatest()
  emit('focus-input')
}

function recallRequest(id: string) {
  recall(id)
  emit('focus-input')
}

function stopRequest() {
  stop()
  emit('focus-input')
}

const contextLabel = computed(() => currentTask.value ? '营销专家 · ' + currentTask.value.title : '营销专家')
const inputPlaceholder = computed(() => {
  if (isRunning.value) return '继续输入，发送后排队处理…'
  if (taskListOpen.value) return '输入新问题，或选择上方的任务继续办理…'
  if (currentTask.value) return '继续询问「' + currentTask.value.title + '」…'
  if (lastTurn.value?.kind === 'clarify') return '在这里补充信息，或选择上面的建议…'
  return thread.value.length ? '继续追问，或告诉我接下来要做什么…' : '描述你想分析的客群或活动目标…'
})

defineExpose({
  sendRequest, stopRequest, newConversation, isRunning, history, restoreThread, threadId, queue,
  draft, setDraft, recallRequest, showTasks, inputPlaceholder, contextLabel
})

function askToStart() {
  if (task.value?.status !== 'approved' || !dialog.value) return
  confirming.value = { id: task.value.id, version: task.value.planVersion }
  dialog.value.showModal()
}

function startApprovedPlan() {
  const approved = confirming.value
  dialog.value?.close()
  if (approved && task.value?.status === 'approved' && task.value.id === approved.id &&
      task.value.planVersion === approved.version) {
    emit('start', approved.id, approved.version)
  }
}

watch(() => [task.value?.id, task.value?.status, task.value?.planVersion], () => {
  if (dialog.value?.open) dialog.value.close()
  if (selectedId.value && !task.value) showTasks()
})
</script>

<template>
  <section class="marketing-expert" tabindex="-1" aria-label="营销专家" @keydown.esc="taskListOpen && toggleTasks()">
    <header class="expert-intro">
      <img class="expert-avatar" :src="marketingExpertAvatar" alt="" width="36" height="36" />
      <h1>营销专家</h1>
      <span class="demo-label">模拟演示</span>
      <div class="expert-tools">
        <button
          type="button" class="btn btn-secondary" :aria-controls="taskListOpen ? 'expert-unfinished-tasks' : undefined"
          aria-label="未完任务"
          :aria-description="readyCount ? readyCount + ' 项待续办' : undefined"
          :aria-expanded="taskListOpen" @click="toggleTasks"
        >
          未完任务 <span v-if="openTasks.length" class="task-count" aria-hidden="true">{{ openTasks.length }}</span>
        </button>
        <button type="button" class="btn btn-secondary" @click="emit('exit')">返回助手</button>
      </div>
    </header>

    <p v-if="storageWarning" role="alert" class="storage-warning">{{ storageWarning }}</p>
    <div ref="viewport" class="expert-viewport" tabindex="-1" @scroll.passive="trackScroll">
      <div class="expert-content" :class="{ 'is-empty-thread': !threadEntries.length && !taskListOpen && !task }">
        <div v-if="!threadEntries.length && !task && !taskListOpen" class="expert-welcome" data-testid="marketing-expert-welcome">
          <img :src="marketingExpertAvatar" alt="" width="68" height="68" />
          <h2>今天要做什么营销任务？</h2>
          <p>告诉我想触达谁、希望达成什么目标。我可以分析客群、起草方案，跟进审批、投放和复盘。</p>
          <div class="request-preset" aria-label="营销提问示例">
            <button
              v-for="example in exampleRequests"
              :key="example.key"
              type="button"
              class="preset-button"
              :data-testid="'marketing-preset-' + example.key"
              @click="fillRequest(example.request)"
            >{{ example.label }}</button>
          </div>
        </div>

        <SectionCard v-if="taskListOpen" id="expert-unfinished-tasks">
          <template #header>
            <SectionHeader :title="showArchive ? '已归档' : '未完任务'" :description="showArchive ? '已完成的活动与复盘报告' : readyCount ? readyCount + ' 项已通过审批，等待你确认启动' : '按最近更新时间排列'">
              <template #actions>
                <button v-if="archivedCount || showArchive" type="button" class="btn btn-secondary" @click="showTasks(!showArchive)">{{ showArchive ? '查看未完任务' : '已归档（' + archivedCount + '）' }}</button>
                <button type="button" class="btn btn-secondary" @click="toggleTasks">{{ task ? '返回详情' : '返回会话' }}</button>
              </template>
            </SectionHeader>
          </template>
          <ul v-if="orderedTasks.length" class="task-list">
            <li
              v-for="item in orderedTasks" :key="item.id" class="task-row"
              :data-testid="'marketing-task-' + item.id"
            >
              <div class="task-copy">
                <strong>{{ item.title }}</strong>
                <span class="meta" :title="item.id">{{ item.campaign?.number || item.id.slice(0, 12) }} · {{ item.planVersion }} · {{ formatTime(item.updatedAt) }} 更新</span>
              </div>
              <div class="task-actions">
                <StatusTag :tone="states[item.status].tone">{{ states[item.status].label }}</StatusTag>
                <button
                  type="button" class="btn" :class="item.status === 'approved' ? 'btn-primary' : 'btn-secondary'"
                  @click="openTask(item.id)"
                >{{ states[item.status].action }}</button>
              </div>
            </li>
          </ul>
          <FeedbackState v-else-if="showArchive" state="empty" title="暂无已归档活动" description="确认复盘结论后，活动会保存在这里。" />
          <FeedbackState v-else state="empty" title="暂无未完任务" description="需要审批或持续跟进的活动会显示在这里。" />
        </SectionCard>

        <div v-if="threadEntries.length && !task && !taskListOpen" class="expert-transcript" role="log" aria-label="营销专家会话">
          <article
            v-for="({ id, request, reply, linkedTask }, index) in threadEntries"
            :key="id"
            class="expert-turn" :data-turn-id="id"
            data-testid="marketing-expert-turn"
          >
            <p class="expert-user-message">{{ request }}</p>
            <div v-if="!reply" class="expert-live-progress" data-testid="marketing-expert-live-run">
              <AgentConversationStates
                v-model:cards-expanded="progressExpanded" :items="liveItems" presentation="cards"
              />
            </div>
            <div v-else class="expert-reply">
              <img class="expert-avatar" :src="marketingExpertAvatar" alt="" width="32" height="32" />
              <div class="expert-reply-body">
                <span class="expert-speaker">营销专家</span>
                <div class="expert-reply-heading">
                  <h2>{{ reply.title }}</h2>
                  <StatusTag v-if="reply.kind === 'insight' && reply.actions.length" tone="neutral">演示数据</StatusTag>
                  <StatusTag v-else-if="reply.kind === 'clarify' && index === threadEntries.length - 1" tone="warning">
                    {{ reply.clarification && reply.clarification !== 'audience' ? '等待确认' : '等待补充' }}
                  </StatusTag>
                </div>
                <p>{{ describeTurn(reply, linkedTask) }}</p>
                <MarketingAudienceInsight
                  v-if="reply.kind === 'insight' && reply.scenario === 'student-winter-v5'"
                  @cite="fillRequest($event, reply.id)"
                />
                <p v-if="linkedTask && !reply.statusTaskId" class="plan-preview">
                  {{ linkedTask.plan.audience }} · {{ linkedTask.plan.channel }} · {{ linkedTask.plan.budget }}
                </p>
                <details v-if="reply.actions.length" class="expert-skill-record">
                  <summary>本次执行记录</summary>
                  <ul class="expert-activity" aria-label="本次执行记录">
                    <li v-for="action in reply.actions" :key="action.label">
                      <strong>{{ action.label }}</strong>
                      <span>{{ action.detail }}</span>
                    </li>
                  </ul>
                </details>
                <div v-if="index === threadEntries.length - 1 && reply.suggestions?.length && (!linkedTask || linkedTask.status === 'draft')" class="reply-task">
                  <button
                    v-for="suggestion in reply.suggestions" :key="suggestion.label"
                    type="button" class="preset-button" :title="suggestion.request"
                    @click="chooseSuggestion(reply, suggestion.request)"
                  >{{ suggestion.label }}</button>
                </div>
                <div v-if="reply.kind === 'stopped' || reply.kind === 'failed'" class="reply-task">
                  <button type="button" class="preset-button" @click="retry(reply)">修改后重发</button>
                </div>
                <div v-if="reply.title === '查看营销任务' && !linkedTask" class="reply-task">
                  <button type="button" class="preset-button" @click="showTasks(/已归档/.test(request))">{{ /已归档/.test(request) ? '查看已归档' : '查看未完任务' }}</button>
                </div>
                <div v-if="linkedTask" class="reply-task">
                  <span class="meta" :title="linkedTask.id">{{ linkedTask.title }} · {{ linkedTask.campaign?.number || linkedTask.id.slice(0, 12) }} · {{ linkedTask.planVersion }}</span>
                  <StatusTag :tone="linkedTask.status === 'draft' ? 'warning' : states[linkedTask.status].tone">
                    {{ linkedTask.status === 'draft' ? '等待确认' : states[linkedTask.status].label }}
                  </StatusTag>
                  <button type="button" class="btn btn-secondary" @click="openTask(linkedTask.id)">
                    {{ states[linkedTask.status].action }}
                  </button>
                </div>
              </div>
            </div>
          </article>
        </div>

        <section v-if="task && !taskListOpen" ref="taskDetail" class="expert-task-detail" data-testid="marketing-task-detail" :data-task-id="task.id" tabindex="-1">
          <ContentPageHeader :title="task.title" :description="task.campaign ? task.campaign.number + ' · ' + task.planVersion : '任务编号　' + task.id">
            <template #status>
              <StatusTag :tone="states[task.status].tone">{{ states[task.status].label }}</StatusTag>
            </template>
            <template #actions>
              <button type="button" class="btn btn-secondary" @click="closeTask">返回会话</button>
            </template>
          </ContentPageHeader>

          <MarketingCampaignDetail
            v-if="task.campaign" :key="task.id" :task="task" :campaign="task.campaign"
            @change="changeCampaign" @launch="askToStart" @exit="emit('exit')"
          />
          <template v-else>
            <SectionCard>
              <template #header>
                <SectionHeader :title="(planReviewed ? '已审方案 · ' : '营销方案 · ') + task.planVersion" />
              </template>
              <p class="original-request"><span>原始需求</span>{{ task.request }}</p>
              <dl class="plan-fields">
                <div><dt>目标人群</dt><dd>{{ task.plan.audience }}</dd></div>
                <div><dt>权益</dt><dd>{{ task.plan.benefit }}</dd></div>
                <div><dt>渠道</dt><dd>{{ task.plan.channel }}</dd></div>
                <div><dt>预算上限</dt><dd>{{ task.plan.budget }}</dd></div>
              </dl>
            </SectionCard>

            <div class="detail-action" aria-live="polite">
              <template v-if="task.status === 'draft'">
                <p>核对人群、权益、渠道和预算后提交审批。</p>
                <button type="button" class="btn btn-primary" @click="emit('submit', task.id, task.planVersion)">提交审批</button>
              </template>
              <template v-else-if="task.status === 'pending'">
                <p>已提交审批。回到助手可模拟审批通过，再从「未完任务」继续办理。</p>
                <button type="button" class="btn btn-secondary" @click="emit('exit')">先离开</button>
              </template>
              <template v-else-if="task.status === 'approved'">
                <p>审批已通过，请核对已审方案并确认启动。</p>
                <button type="button" class="btn btn-primary" @click="askToStart">确认启动投放</button>
              </template>
              <p v-else>已按方案 {{ task.planVersion }} 启动模拟投放。</p>
            </div>

            <SectionCard v-if="task.submittedAt || task.approvedAt || task.startedAt" size="compact">
              <template #header><SectionHeader title="审批记录" /></template>
              <div class="approval-record" aria-live="polite">
                <p v-if="task.submittedAt"><span class="record-time">{{ formatTime(task.submittedAt) }}</span>已提交审批 · {{ task.planVersion }}</p>
                <p v-if="task.approvedAt"><span class="record-time">{{ formatTime(task.approvedAt) }}</span>审批通过 · 已审批方案 {{ task.planVersion }}</p>
                <p v-if="task.startedAt"><span class="record-time">{{ formatTime(task.startedAt) }}</span>已按 {{ task.planVersion }} 模拟启动投放</p>
              </div>
            </SectionCard>

            <SectionCard v-if="task.actions?.length" size="compact" data-testid="marketing-task-activity">
              <template #header><SectionHeader title="本次执行记录" /></template>
              <ul class="expert-activity">
                <li v-for="action in task.actions" :key="action.label">
                  <strong>{{ action.label }}</strong>
                  <span>{{ action.detail }}</span>
                </li>
              </ul>
            </SectionCard>
          </template>
        </section>
      </div>
    </div>
    <div v-if="!taskListOpen && !task && !followLatest && threadEntries.length" class="jump-latest">
      <button type="button" class="preset-button" @click="focusLatest">回到最新消息</button>
    </div>
    <div v-if="currentTask && !task && !taskListOpen && anchoredTurn?.id !== lastTurn?.id" class="context-strip">
      正在跟进 {{ currentTask.title }} · {{ currentTask.campaign?.number || currentTask.id.slice(0, 12) }}
      <button type="button" class="preset-button" @click="contextTurnId = ''; focusLatest()">回到最新对话</button>
    </div>

    <div v-if="replacedDraft && !task && !taskListOpen" class="context-strip">
      已替换输入内容
      <button type="button" class="preset-button" @click="restoreDraft">恢复原输入</button>
    </div>

    <dialog ref="dialog" class="launch-dialog" aria-labelledby="marketing-poc-launch-title" @close="confirming = null">
      <template v-if="task">
        <h2 id="marketing-poc-launch-title">按已审方案启动投放？</h2>
        <p>{{ task.title }} · 已审方案 {{ task.planVersion }}<br />{{ task.campaign?.number || task.id }}</p>
        <p>{{ task.plan.audience }} · {{ task.plan.channel }}<br />{{ task.plan.benefit }} · {{ task.plan.budget }}</p>
        <p v-if="task.campaign">首批试投 738 人。送达率和投诉率达标后，再由你确认放量。</p>
        <p>本次只模拟投放，不会向客户发送消息或发券。</p>
        <div class="dialog-actions">
          <button type="button" class="btn btn-secondary" autofocus @click="dialog?.close()">返回检查</button>
          <button type="button" class="btn btn-primary" @click="startApprovedPlan">确认启动（模拟）</button>
        </div>
      </template>
    </dialog>
  </section>
</template>

<style scoped>
.marketing-expert {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  container-type: inline-size;
  background: var(--color-bg);
  color: var(--color-text);
}
.expert-intro {
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
  flex: none;
  padding: var(--space-3, 12px) max(var(--space-4, 16px), calc((100% - 1008px) / 2));
  border-bottom: 1px solid var(--color-border-subtle);
  background: var(--color-surface);
}
.expert-avatar,
.expert-welcome img {
  border-radius: var(--radius-md, 8px);
  object-fit: cover;
}
.expert-intro h1 {
  margin: 0;
  font-size: var(--text-lg, 18px);
  line-height: 1.3;
}
.demo-label, .plan-preview {
  color: var(--color-text-secondary);
  font-size: var(--text-sm, 13px);
}
.storage-warning, .context-strip, .jump-latest {
  text-align: center;
  padding-block: var(--space-2, 8px);
  font-size: var(--text-sm, 13px);
}
.storage-warning { color: var(--color-danger); }
.context-strip .preset-button { margin-left: var(--space-2, 8px); }
.expert-tools {
  display: flex;
  align-items: center;
  gap: var(--space-2, 8px);
  margin-inline-start: auto;
}
.task-count {
  min-width: 1em;
  padding: 1px var(--space-1, 4px);
  border-radius: var(--radius-sm, 4px);
  background: var(--color-primary-subtle);
  color: var(--color-primary);
}
.expert-viewport {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
.expert-content,
.expert-task-detail {
  display: grid;
  align-content: start;
  gap: var(--space-4, 16px);
}
.expert-content {
  box-sizing: border-box;
  max-width: 1056px;
  margin-inline: auto;
  padding: var(--space-6, 24px);
}
.expert-content.is-empty-thread {
  min-height: 100%;
  align-content: center;
}
.expert-task-detail {
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  scroll-margin-top: var(--space-4, 16px);
}
.expert-welcome {
  padding: clamp(18px, 4cqw, 52px) var(--space-4, 16px);
  text-align: center;
}
.expert-welcome h2 {
  margin: var(--space-3, 12px) 0 0;
  font-size: var(--text-2xl, 24px);
}
.expert-welcome p {
  margin: var(--space-2, 8px) 0 0;
  color: var(--color-text-secondary);
}
.expert-transcript, .expert-turn {
  display: grid;
  gap: var(--space-4, 16px);
  min-width: 0;
}
.expert-transcript {
  gap: var(--space-6, 24px);
}
.expert-user-message {
  min-width: 0;
  overflow-wrap: anywhere;
  justify-self: end;
  max-width: min(80%, 620px);
  margin: 0;
  padding: var(--space-3, 12px) var(--space-4, 16px);
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-lg, 12px);
  background: var(--color-primary-subtle);
  color: var(--color-text);
  white-space: pre-wrap;
}
.expert-live-progress {
  margin-inline-start: calc(32px + var(--space-3, 12px));
}
.expert-reply {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: var(--space-3, 12px);
}
.expert-reply-body {
  min-width: 0;
  padding: var(--space-3, 12px) var(--space-4, 16px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg, 12px);
  background: var(--color-surface);
}
.expert-speaker {
  color: var(--color-text-secondary);
  font-size: var(--text-xs, 12px);
}
.expert-reply-heading,
.reply-task {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
  margin-top: var(--space-2, 8px);
}
.expert-reply-heading h2 {
  margin: 0;
  font-size: var(--text-base, 16px);
}
.expert-reply p {
  margin: var(--space-2, 8px) 0;
}
.expert-skill-record summary {
  width: fit-content;
  color: var(--color-text-secondary);
  font-size: var(--text-sm, 13px);
  cursor: pointer;
}
.expert-skill-record .expert-activity {
  margin-top: var(--space-2, 8px);
}

.expert-activity {
  display: grid;
  gap: var(--space-2, 8px);
  margin: 0;
  padding: 0;
  list-style: none;
}
.expert-activity li {
  display: grid;
  grid-template-columns: minmax(106px, max-content) minmax(0, 1fr);
  gap: var(--space-2, 8px);
  padding: var(--space-2, 8px) var(--space-3, 12px);
  border-radius: var(--radius-md, 8px);
  background: var(--color-surface-subtle);
  font-size: var(--text-sm, 13px);
}
.expert-activity li span { color: var(--color-text-secondary); }
.request-preset {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-2, 8px);
  margin-top: var(--space-4, 16px);
  color: var(--color-text-secondary);
  font-size: var(--text-sm, 13px);
}
.preset-button {
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-md);
  padding: var(--space-1, 4px) var(--space-2, 8px);
  background: var(--color-surface);
  font: inherit;
  color: var(--color-primary);
  cursor: pointer;
}
.preset-button:hover, .preset-button:focus-visible { background: var(--color-primary-subtle); }
.task-copy strong { font-weight: 600; }
.task-row, .task-actions, .detail-action, .dialog-actions {
  display: flex;
  align-items: center;
  gap: var(--space-3, 12px);
}
.marketing-expert .btn { flex-shrink: 0; }
.task-list, .approval-record p, .detail-action p, .plan-fields, .launch-dialog h2 { margin: 0; }
.task-list { list-style: none; padding: 0; }
.task-row { justify-content: space-between; padding-block: var(--space-3, 12px); }
.task-row:first-child { padding-top: 0; }
.task-row:last-child { padding-bottom: 0; }
.task-row + .task-row { border-top: 1px solid var(--color-border-subtle); }
.task-copy { display: grid; gap: var(--space-1, 4px); min-width: 0; }
.expert-content, .launch-dialog { overflow-wrap: anywhere; }
.meta, .record-time, .original-request span, .plan-fields dt {
  color: var(--color-text-secondary);
  font-size: var(--text-sm, 13px);
}
.record-time, .original-request span { margin-inline-end: var(--space-3, 12px); }
.expert-content :deep(.content-page-header .cs-status-tag) { margin-top: var(--space-2, 8px); }
.original-request { margin: 0 0 var(--space-4, 16px); }
.plan-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4, 16px);
  border-top: 1px solid var(--color-border-subtle);
  padding-top: var(--space-4, 16px);
}
.plan-fields dd { margin: var(--space-1, 4px) 0 0; }
.approval-record { display: grid; gap: var(--space-2, 8px); }
.detail-action {
  justify-content: space-between;
  padding: var(--space-4, 16px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-primary-subtle);
}
.launch-dialog {
  box-sizing: border-box;
  width: min(440px, calc(100% - 32px));
  margin: auto;
  padding: var(--space-5, 20px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  color: var(--color-text);
}
.launch-dialog::backdrop { background: var(--color-text); opacity: 0.32; }
.launch-dialog h2 { font-size: var(--text-lg, 18px); }
.launch-dialog p { margin: var(--space-3, 12px) 0 var(--space-5, 20px); color: var(--color-text-secondary); }
.dialog-actions { justify-content: flex-end; flex-wrap: wrap; }
@container (max-width: 719px) {
  .expert-content { padding: var(--space-4, 16px); }
  .task-row, .detail-action { align-items: flex-start; flex-direction: column; }
  .task-actions { flex-wrap: wrap; }
}
@container (max-width: 479px) {
  .demo-label { display: none; }
  .expert-intro { padding: var(--space-2, 8px); }
  .expert-tools { flex-wrap: wrap; }
  .expert-activity li { grid-template-columns: minmax(0, 1fr); gap: var(--space-1, 4px); }
  .expert-user-message { max-width: 92%; }
  .plan-fields { grid-template-columns: minmax(0, 1fr); }
}
</style>
