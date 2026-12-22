<template>
  <!--
    完整还原原版 #ai-panel 结构，class 一字不改。
    .open 类 → aiOpen  (对应原 panel.classList.toggle('open', STATE.aiOpen))
    拖拽调宽、快捷标签、历史会话弹层均在此组件内实现。
  -->
  <div
    class="ai-panel"
    id="ai-panel"
    :class="{ open: aiOpen, resizing: dragActive, 'ai-workspace-expanded': workspaceExpanded, 'ai-workspace-restoring': restoringSidebar }"
    :style="[panelWidthStyle, workspaceBoundsStyle]"
    :aria-hidden="aiOpen ? undefined : 'true'"
    :inert="aiOpen ? undefined : true"
    ref="panelEl"
  >
    <!-- 左边拖拽把手 -->
    <div
      v-show="!workspaceExpanded" class="ai-resize-handle" :class="{ active: dragActive }"
      id="ai-resize-handle" ref="handleEl" role="separator" tabindex="0"
      aria-label="调整 AI 助手宽度，向左拖动可全屏展开" aria-orientation="vertical"
      aria-controls="ai-panel" :aria-valuemin="separatorMin" :aria-valuemax="separatorMax" :aria-valuenow="separatorValue"
      :aria-valuetext="`${separatorValue} 像素，使用左右方向键调整宽度，按 Enter 全屏展开`"
      title="向左拖动可全屏展开，也可按 Enter 展开"
      @pointerdown="beginDrag" @keydown="onHandleKeydown" @lostpointercapture="cancelDrag"
    ></div>

    <AgentPanelHeader
      :attention-label="attentionLabel"
      :workspace-expanded="workspaceExpanded"
      @open-skill-manager="openSkillManager"
      @new-conversation="openNewAssistantConversation"
      @open-history="openHistory"
      @toggle-workspace="aiStore.setWorkspaceExpanded(!workspaceExpanded)"
      @toggle-ai="aiStore.toggleOpen()"
    />

    <button
      v-if="marketingPocEnabled && aiOpen && !showExpertSelection && !showMarketingExpert"
      ref="sidebarMarketingExpertButton"
      class="sidebar-marketing-expert"
      type="button"
      aria-label="进入营销专家"
      aria-describedby="sidebar-marketing-expert-description"
      @click="openMarketingExpert"
    >
      <img :src="marketingExpertAvatar" alt="" width="36" height="36" />
      <span>
        <strong>营销专家</strong>
        <small id="sidebar-marketing-expert-description">{{ marketingExpert?.isRunning ? '正在处理你的需求…' : '客群分析与活动运营' }}</small>
      </span>
      <span class="sidebar-marketing-expert-action" aria-hidden="true">进入 →</span>
    </button>

    <div v-if="marketingError" role="alert" class="marketing-error">
      {{ marketingError }}
      <button type="button" class="btn btn-secondary" @click="marketingError = ''">知道了</button>
    </div>

    <section
      v-if="marketingPocEnabled && aiOpen && !showMarketingExpert && receiptTasks.length"
      class="marketing-poc-receipt" aria-label="POC 审批回执模拟"
    >
      <div class="receipt-content">
        <div class="receipt-heading">
          <strong>活动审批 · 模拟演示</strong>
          <button type="button" class="receipt-link" @click="openMarketingTasks">查看未完任务</button>
        </div>
        <MarketingApprovalReceipt
          v-for="task in receiptTasks" :key="task.id" :task="task"
          @decide="updateMarketingTask"
        />
      </div>
    </section>

    <WorkbenchExpertDirectory
      v-if="showExpertSelection"
      ref="expertDirectory"
      :working="Boolean(marketingExpert?.isRunning)"
      @select-marketing="openMarketingExpert"
    />

    <MarketingExpertPoc
      v-if="marketingPocEnabled"
      v-show="showMarketingExpert"
      ref="marketingExpert"
      :visible="showMarketingExpert"
      :tasks="marketingTasks"
      @tasks-changed="refreshMarketingTasks"
      @campaign="updateMarketingTask"
      @focus-input="focusComposer"
      @submit="(id, version) => updateMarketingTask(id, 'submit', version)"
      @start="(id, version) => updateMarketingTask(id, 'start', version)"
      @exit="exitMarketingExpert"
    />

    <AgentMessageList
      v-if="!showMarketingExpert && !showExpertSelection"
      :messages="messages"
      :loading="loading"
      :activity-items="activityItems"
      :current-page-id="route.meta?.pageId || ''"
      :conversation-id="aiStore.localConvId"
      @quick-send="quickSend"
      :can-confirm-schedule="Boolean(schedules.setup?.trial)"
      @confirm-schedule="aiStore.confirmScheduleTrial"
      @configure-schedule="aiStore.startScheduleSetup()"
      @open-report="openReportArtifact"
      @download-report="downloadReportArtifact"
      @run-action="runTaskAction"
    />

    <AgentComposer
      ref="assistantComposer"
      :input-text="showMarketingExpert ? marketingExpert?.draft : aiStore.inputText"
      :input-label="showMarketingExpert ? '与营销专家对话' : undefined"
      :context-label="showMarketingExpert ? marketingExpert?.contextLabel : undefined"
      :text-only="showMarketingExpert"
      :roomy="workspaceExpanded && marketingPocEnabled"
      :attached-file="attachedFile"
      :attached-files="attachedFiles"
      :active-shortcut="activeShortcut"
      :shortcuts="shortcuts"
      :input-placeholder="composerPlaceholder"
      :queued-messages="showMarketingExpert ? marketingExpert?.queue : queuedMessages"
      :queue-notice="queueNotice"
      :loading="showMarketingExpert ? Boolean(marketingExpert?.isRunning) : loading"
      :shortcut-query="aiStore.shortcutQuery"
      @update-input="updateComposerDraft"
      @send="sendComposerMessage"
      @stop="marketingExpert?.stopRequest()"
      @recall="marketingExpert?.recallRequest($event)"
      @send-shortcut="sendShortcut"
      @attach-file="aiStore.attachFile"
      @clear-file="aiStore.clearFile"
      @show-usage-notice="aiStore.reviewUsageNotice()"
    />
  </div>

  <Teleport to="body">
    <div
      v-if="dragActive" class="ai-drag-shield" :class="{ 'is-expand-ready': expandReady }"
      :style="dragPreviewStyle" aria-hidden="true"
    >
      <div class="ai-drag-preview">
        <span class="ai-drag-hint">{{ expandReady ? '松开展开 AI 助手' : '继续向左拖动可全屏展开' }}</span>
      </div>
    </div>
  </Teleport>

  <!-- ===== 历史对话弹层（对应原 #ai-conversation-modal）===== -->
  <Teleport to="body">
    <div
      v-if="historyVisible"
      class="ai-conversation-modal open"
      id="ai-conversation-modal"
      @click.self="closeHistory" @keydown.esc.stop="closeHistory"
    >
      <div class="ai-conversation-panel" role="dialog" aria-label="AI 历史会话">
        <div class="ai-conversation-head">
          <div>
            <div class="ai-conversation-title">历史会话</div>
            <div class="ai-conversation-meta">{{ expertHistory ? '打开对话可继续追问，活动审批进度请看「未完任务」。' : '查看、恢复或删除右侧 AI 助手的会话记录' }}</div>
          </div>
          <div class="ai-conversation-actions">
            <button class="btn btn-primary" @click="doNewConversation">新开会话</button>
            <button class="agent-skill-modal-close" @click="closeHistory" title="关闭">×</button>
          </div>
        </div>
        <div v-if="marketingPocEnabled" class="history-switch" aria-label="选择会话类型">
          <button type="button" :aria-pressed="!expertHistory" @click="expertHistory = false">AI 助手</button>
          <button type="button" :aria-pressed="expertHistory" @click="expertHistory = true">营销专家</button>
        </div>
        <div v-if="expertHistory" class="ai-conversation-body">
          <div v-if="!marketingExpert?.history.length" class="ai-conversation-empty">
            <b>暂无营销专家对话</b>
            <span>你和营销专家的问答会保存在这里。</span>
          </div>
          <div
            v-for="item in marketingExpert?.history" :key="item.id" class="ai-conversation-item"
            :class="{ active: showMarketingExpert && item.id === marketingExpert?.threadId }"
            data-testid="marketing-history-item"
          >
            <div class="ai-conversation-item-main">
              <div class="ai-conversation-item-title" :title="item.title">{{ item.title }}</div>
              <div class="ai-conversation-item-preview">{{ item.preview }}</div>
              <div class="ai-conversation-item-meta">
                {{ item.updatedAt ? formatDate(item.updatedAt) + ' · ' : '' }}{{ item.count }} 轮对话{{ showMarketingExpert && item.id === marketingExpert?.threadId ? ' · 当前会话' : '' }}
              </div>
            </div>
            <div class="ai-conversation-item-actions">
              <button type="button" class="btn btn-secondary" @click="restoreExpertHistory(item.id)">打开</button>
            </div>
          </div>
        </div>
        <div v-else class="ai-conversation-body">
          <div v-if="!historyList.length" class="ai-conversation-empty">
            <b>暂无历史会话</b>
            <span>开始提问后，这里会自动保存记录。</span>
            <button v-if="lastDeletedConversation" type="button" class="btn btn-secondary" @click="undoDelete">撤销删除</button>
          </div>
          <div
            v-for="item in historyList"
            :key="item.id"
            class="ai-conversation-item"
            :class="{ active: item.id === aiStore.localConvId }"
          >
            <div class="ai-conversation-item-main">
              <div class="ai-conversation-item-title">{{ item.title || '未命名会话' }}</div>
              <div class="ai-conversation-item-preview">{{ historyPreview(item) }}</div>
              <div class="ai-conversation-item-meta">
                {{ formatDate(item.updatedAt) }} · {{ item.messages?.length || 0 }} 条消息{{ item.id === aiStore.localConvId ? ' · 当前会话' : '' }}
              </div>
            </div>
            <div class="ai-conversation-item-actions">
              <template v-if="pendingDeleteId === item.id">
                <span class="ai-conversation-delete-confirm">确认删除？</span>
                <button class="btn btn-secondary" @click="pendingDeleteId = ''">取消</button>
                <button class="btn btn-danger" @click="confirmDelete(item.id)">确认删除</button>
              </template>
              <template v-else>
                <button class="btn btn-secondary" @click="doRestore(item.id)">打开</button>
                <button class="btn btn-secondary danger" @click="requestDelete(item.id)">删除</button>
              </template>
            </div>
          </div>
          <div v-if="taskLogs.length" class="ai-conversation-empty" style="text-align:left">
            <b style="display:block;margin-bottom:8px;color:var(--text)">任务日志</b>
            <div
              v-for="log in taskLogs"
              :key="log.id"
              class="ai-conversation-item"
              style="margin-top:8px"
            >
              <div class="ai-conversation-item-main">
                <div class="ai-conversation-item-title">{{ log.title }}</div>
                <div class="ai-conversation-item-preview">{{ log.pageLabel }} · {{ log.status }}</div>
                <div class="ai-conversation-item-meta">{{ formatDate(log.at) }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { AI_REPORT_ARTIFACTS, useAIStore } from '@/stores/ai'
import { useScheduledTasksStore } from '@/stores/scheduledTasks'
import { useAppStore, getPageLabel } from '@/stores/app'
import { downloadTextFile } from '@/utils/download'
import { ensureNativeWorkbenchRuntime } from '@/adapters/legacyWorkbench/nativeWorkbenchRuntime'
import { useBodyClass } from '@/composables/useBodyClass'
import { useAiPanelLayout } from '@/composables/useAiPanelLayout'
import { useAiWorkspaceExpansion } from '@/composables/useAiWorkspaceExpansion'
import { useAiPanelDrag } from '@/composables/useAiPanelDrag'
import AgentPanelHeader from '@/components/agent/AgentPanelHeader.vue'
import AgentMessageList from '@/components/agent/AgentMessageList.vue'
import AgentComposer from '@/components/agent/AgentComposer.vue'
import MarketingExpertPoc from './MarketingExpertPoc.vue'
import WorkbenchExpertDirectory from './WorkbenchExpertDirectory.vue'
import marketingExpertAvatar from '@/assets/marketing-expert-avatar.jpg'
import { allowPocSimulation, isPocWorkbench } from '@/config/runtimeMode'
import MarketingApprovalReceipt from './MarketingApprovalReceipt.vue'
import { readMarketingExpertPocTasks, transitionMarketingExpertPocTask } from '@/services/marketingExpertPocTasks'

const aiStore  = useAIStore()
const schedules = useScheduledTasksStore()
const appStore = useAppStore()
const route    = useRoute()
const router   = useRouter()

const {
  open: aiOpen, workspaceExpanded, messages, loading, panelWidth,
  attachedFile, attachedFiles, activeShortcut, shortcuts, inputPlaceholder,
  queuedMessages, queueNotice, taskLogs, activityItems
} = storeToRefs(aiStore)

const marketingPocEnabled = allowPocSimulation && isPocWorkbench
const sidebarMarketingExpertButton = ref(null)
const expertDirectory = ref(null)
const marketingExpert = ref(null)
const assistantComposer = ref(null)
const marketingError = ref('')
const expertHistory = ref(false)
const marketingExpertOpenedFromSidebar = ref(false)
const marketingExpertOpen = ref(false)
const restoredConversationId = ref('')
const marketingTasks = ref(marketingPocEnabled ? readMarketingExpertPocTasks() : [])
const receiptTasks = computed(() => marketingTasks.value
  .filter(task => ['pending', 'final', 'approved', 'rejected'].includes(task.status))
  .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)))
const showMarketingExpert = computed(() => marketingPocEnabled && aiOpen.value && workspaceExpanded.value && marketingExpertOpen.value)
const showExpertSelection = computed(() =>
  marketingPocEnabled && aiOpen.value && workspaceExpanded.value && !marketingExpertOpen.value &&
  !loading.value && restoredConversationId.value !== aiStore.localConvId &&
  messages.value.every(message => message.demoReportQuery || message.demoReportEntry)
)

const composerPlaceholder = computed(() => {
  if (showMarketingExpert.value) return marketingExpert.value?.inputPlaceholder
  if (showExpertSelection.value) return '直接问 AI 助手，或输入 @营销专家 发起营销任务…'
  return inputPlaceholder.value
})

function focusComposer() {
  nextTick(() => assistantComposer.value?.focusInput())
}

function enterExpert() {
  schedules.resetDialogue()
  refreshMarketingTasks()
  if (!showMarketingExpert.value) marketingExpertOpenedFromSidebar.value = !workspaceExpanded.value
  if (!workspaceExpanded.value) aiStore.setWorkspaceExpanded(true)
  marketingExpertOpen.value = true
  marketingError.value = ''
}

const mention = /^[@＠]营销专家[，,：:\s]*/
function openMarketingExpert() {
  enterExpert()
  const text = aiStore.inputText.trim()
  // Selecting a role after typing a brief should keep the text editable.
  if (text && !attachedFiles.value.length && !loading.value) {
    marketingExpert.value.newConversation()
    marketingExpert.value.setDraft(text.replace(mention, ''))
    aiStore.inputText = ''
  }
  focusComposer()
}

function openMarketingTasks() {
  enterExpert()
  marketingExpert.value.showTasks()
}

function exitMarketingExpert() {
  marketingExpertOpen.value = false
  if (marketingExpertOpenedFromSidebar.value) aiStore.setWorkspaceExpanded(false)
  nextTick(() => {
    if (showExpertSelection.value) expertDirectory.value?.focusMarketingEntry()
    else sidebarMarketingExpertButton.value?.focus()
  })
}

function openNewAssistantConversation() {
  if (showMarketingExpert.value) {
    marketingExpert.value?.newConversation()
    return
  }
  marketingExpertOpen.value = false
  marketingExpert.value?.newConversation()
  restoredConversationId.value = ''
  aiStore.newConversation()
  focusComposer()
}

function refreshMarketingTasks() {
  marketingTasks.value = readMarketingExpertPocTasks()
}

function updateComposerDraft(value) {
  if (showMarketingExpert.value) marketingExpert.value.setDraft(value)
  else aiStore.inputText = value
}

function sendComposerMessage() {
  if (showMarketingExpert.value) return marketingExpert.value.sendRequest()
  if (marketingPocEnabled && mention.test(aiStore.inputText.trim())) {
    if (loading.value) {
      marketingError.value = '助手正在回答。请等本轮结束后再发送给营销专家。'
      return
    }
    if (attachedFiles.value.length) {
      marketingError.value = '营销专家目前只支持文字。请移除附件后再发送。'
      return
    }
    openMarketingExpert()
    marketingExpert.value.sendRequest()
    return
  }
  return sendMsg()
}

function updateMarketingTask(id, action, version, payload) {
  try {
    const updated = transitionMarketingExpertPocTask(id, action, undefined, version, payload)
    marketingError.value = updated ? '' : '任务状态或方案版本已更新，请重新核对。'
  } catch {
    marketingError.value = '未能保存此次操作，请检查浏览器存储空间后重试。'
  }
  refreshMarketingTasks()
}

watch(() => aiOpen.value && workspaceExpanded.value, (expanded) => {
  if (expanded) return
  marketingExpertOpen.value = false
})

// ---- DOM 引用 ----
const panelEl     = ref(null)
const handleEl    = ref(null)

const { panelWidthStyle, clampPanelWidthToViewport } = useAiPanelLayout(panelEl)
const { workspaceBoundsStyle, restoringSidebar } = useAiWorkspaceExpansion(panelEl, computed(() => route.path))
const {
  dragActive, expandReady, dragPreviewStyle, separatorMin, separatorMax, separatorValue,
  beginDrag, onHandleKeydown, cancelDrag
} = useAiPanelDrag(panelEl, handleEl)
const modalBodyClass = useBodyClass('agent-skill-modal-open')

let _layoutResizeTimer = 0

function notifyWorkbenchResize() {
  window.dispatchEvent(new Event('resize'))
  window.clearTimeout(_layoutResizeTimer)
  _layoutResizeTimer = window.setTimeout(() => window.dispatchEvent(new Event('resize')), 320)
}

watch(aiOpen, (isOpen) => {
  if (!isOpen && panelEl.value?.contains(document.activeElement)) {
    nextTick(() => document.getElementById('ai-toggle-btn')?.focus())
  }
  nextTick(notifyWorkbenchResize)
})

watch(panelWidth, () => nextTick(notifyWorkbenchResize))
watch(workspaceExpanded, () => {
  nextTick(notifyWorkbenchResize)
})

// ---- 关注标签（对应 aiCurrentPageAttentionLabel）----
const attentionLabel = computed(() => {
  const pid = route.meta?.pageId || ''
  return getPageLabel(pid) || '联想门户工作台'
})

function openReportArtifact(id) {
  aiStore.openReportArtifact(id, appStore)
}

function downloadReportArtifact(id) {
  const report = AI_REPORT_ARTIFACTS[id]
  if (!report) return
  const isHtml = Boolean(report.previewHtml)
  downloadTextFile({
    content: isHtml ? report.previewHtml : `# ${report.title}\n\n${report.content || report.summary || ''}`,
    fileName: `${String(report.title || 'AI 报告').replace(/[\\/:*?"<>|]/g, '_')}.${isHtml ? 'html' : 'md'}`,
    mimeType: isHtml ? 'text/html;charset=utf-8' : 'text/markdown;charset=utf-8'
  })
}

// ---- 发送消息 ----
async function sendMsg() {
  const pageId = route.meta?.pageId || ''
  await aiStore.send(pageId, { router, appStore })
}

function quickSend(text) {
  aiStore.quickSend(text, route.meta?.pageId || '', { router, appStore })
}

function sendShortcut(label) {
  // Shortcuts belong to the assistant; keep the expert and its draft mounted.
  if (showMarketingExpert.value) marketingExpertOpen.value = false
  aiStore.sendShortcut(label, route.meta?.pageId || '', { router, appStore })
  if (label === '我的定时任务') focusComposer()
}

function runTaskAction(action) {
  aiStore.runTaskAction(action, route.meta?.pageId || '', { router, appStore })
}

// ---- 历史对话 ----
const historyVisible = ref(false)
const historyList    = ref([])
const pendingDeleteId = ref('')
const lastDeletedConversation = ref(null)
watch(() => schedules.setup, draft => {
  if (draft && aiOpen.value && !showMarketingExpert.value) focusComposer()
})
watch(() => schedules.scope, () => {
  closeHistory()
  historyList.value = []
  lastDeletedConversation.value = null
})

function openHistory() {
  expertHistory.value = showMarketingExpert.value
  historyList.value = aiStore.loadConversations()
  pendingDeleteId.value = ''
  historyVisible.value = true
  nextTick(() => document.querySelector('#ai-conversation-modal .agent-skill-modal-close')?.focus())
  modalBodyClass.add()
}

function closeHistory() {
  historyVisible.value = false
  modalBodyClass.remove()
  panelEl.value?.querySelector('.ai-action-history')?.focus()
}

function restoreExpertHistory(id) {
  closeHistory()
  enterExpert()
  marketingExpert.value.restoreThread(id)
}

function doNewConversation() {
  closeHistory()
  if (expertHistory.value) enterExpert()
  else marketingExpertOpen.value = false
  openNewAssistantConversation()
}

function doRestore(id) {
  marketingExpertOpen.value = false
  aiStore.restoreConversation(id)
  restoredConversationId.value = id
  closeHistory()
}

function requestDelete(id) {
  pendingDeleteId.value = id
}

function confirmDelete(id) {
  lastDeletedConversation.value = historyList.value.find(item => item.id === id) || null
  aiStore.deleteConversation(id)
  historyList.value = aiStore.loadConversations()
  pendingDeleteId.value = ''
}

function undoDelete() {
  if (!lastDeletedConversation.value) return
  aiStore.saveConversations([lastDeletedConversation.value, ...aiStore.loadConversations()])
  historyList.value = aiStore.loadConversations()
  lastDeletedConversation.value = null
}

function historyPreview(item) {
  const msgs = item.messages || []
  const last = msgs[msgs.length - 1]
  return last?.text ? last.text.replace(/\s+/g, ' ').slice(0, 80) : '暂无内容'
}

function formatDate(dateStr) {
  try { return new Date(dateStr || Date.now()).toLocaleString('zh-CN') } catch { return '' }
}

// ---- 打开 Skill 管理 ----
async function openSkillManager() {
  try {
    await ensureNativeWorkbenchRuntime(router)
    window.openSkillManagerOverlay?.()
  } catch {
    appStore.ensureStaticTab('agent.skills')
    appStore.setActiveStaticTab('agent.skills')
    router.push('/agent/skills')
  }
}

// ---- window resize：重新计算面板宽度边界 ----
function _onWindowResize() {
  clampPanelWidthToViewport()
}

onMounted(() => {
  schedules.start()
  window.addEventListener('resize', _onWindowResize)
  aiStore.restoreState()
  if (!marketingPocEnabled) aiStore.seedDemoReportCards(route.meta?.pageId || 'portal.home')
})

onBeforeUnmount(() => {
  window.clearTimeout(_layoutResizeTimer)
  schedules.stop()
  window.removeEventListener('resize', _onWindowResize)
})
</script>

<style scoped>
.ai-resize-handle {
  touch-action: none;
}

.ai-resize-handle:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.ai-drag-shield {
  position: fixed;
  inset: var(--ai-drag-top) 0 0 var(--ai-drag-left);
  z-index: 120;
  cursor: col-resize;
  user-select: none;
  touch-action: none;
}

.ai-drag-preview {
  position: absolute;
  inset: var(--space-2, 8px);
  border: 2px solid transparent;
  border-radius: var(--radius-md);
  pointer-events: none;
}

.ai-drag-hint {
  position: absolute;
  top: var(--space-4, 16px);
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100% - 32px);
  padding: var(--space-2, 8px) var(--space-4, 16px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font-size: var(--text-sm, 13px);
  white-space: nowrap;
}

.is-expand-ready .ai-drag-preview {
  border-color: var(--color-primary);
  background: var(--color-primary-subtle);
}

.is-expand-ready .ai-drag-hint {
  border-color: var(--color-primary);
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.sidebar-marketing-expert {
  display: grid;
  flex: none;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3, 12px);
  min-width: 0;
  margin: var(--space-3, 12px) var(--space-4, 16px) 0;
  padding: var(--space-2, 8px) var(--space-3, 12px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg, 12px);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.sidebar-marketing-expert:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-subtle);
}

.sidebar-marketing-expert:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.sidebar-marketing-expert img {
  border-radius: var(--radius-md, 8px);
  object-fit: cover;
}

.sidebar-marketing-expert strong,
.sidebar-marketing-expert small {
  display: block;
}

.sidebar-marketing-expert small {
  color: var(--color-text-secondary);
  font-size: var(--text-xs, 12px);
}

.sidebar-marketing-expert-action {
  color: var(--color-primary);
  font-size: var(--text-xs, 12px);
  white-space: nowrap;
}

.marketing-poc-receipt {
  flex: none;
  max-height: 27%;
  overflow: auto;
  padding: var(--space-3, 12px) var(--space-4, 16px);
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface);
  font-size: var(--text-sm, 13px);
}
.receipt-content, .ai-workspace-expanded .sidebar-marketing-expert {
  width: min(100%, 1008px);
  margin-inline: auto;
}
.ai-workspace-expanded .sidebar-marketing-expert { width: min(calc(100% - 32px), 1008px); }
.receipt-heading, .marketing-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2, 8px);
}
.marketing-error { padding: var(--space-3, 12px); color: var(--color-danger); }
.history-switch {
  display: flex;
  gap: var(--space-4, 16px);
  padding-inline: var(--space-5, 20px);
  border-bottom: 1px solid var(--color-border);
}
.history-switch button, .receipt-link {
  color: var(--color-primary);
  border: none;
  background: transparent;
  padding: var(--space-1, 4px) 0;
  cursor: pointer;
  font: inherit;
}
.history-switch button { padding-block: var(--space-3, 12px); color: var(--color-text-secondary); }
.history-switch button[aria-pressed="true"] { color: var(--color-primary); box-shadow: inset 0 -2px var(--color-primary); }
.ai-conversation-item-preview { overflow-wrap: anywhere; }
/* User-approved workspace mode. Ordinary side-panel typography and rhythm are
   inherited unchanged; these rules change only coverage and reading widths. */
.ai-panel.ai-workspace-restoring {
  transition: none;
}

.ai-panel.open.ai-workspace-expanded {
  position: fixed !important;
  inset: var(--ai-workspace-top) auto auto var(--ai-workspace-left);
  width: var(--ai-workspace-width) !important;
  min-width: 0 !important;
  max-width: var(--ai-workspace-width) !important;
  height: var(--ai-workspace-height);
  z-index: 50 !important;
  overflow: hidden !important;
  transition: none;
  container-type: inline-size;
}

.ai-workspace-expanded :deep(.ai-messages > .ai-msg) {
  width: 100%;
  max-width: 780px;
  margin-inline: auto;
}

.ai-workspace-expanded :deep(.ai-input-area) {
  width: 100%;
  max-width: 812px !important;
  align-self: center;
}

.ai-workspace-expanded :deep(.ai-input-area.is-roomy) {
  max-width: 1040px !important;
}

.ai-workspace-expanded :deep(.ai-report-artifact-list) {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
}

.ai-workspace-expanded :deep(.ai-panel-actions) {
  flex-shrink: 0;
}

@container (max-width: 479px) {
  .ai-workspace-expanded :deep(.ai-panel-header) {
    flex-wrap: wrap;
    height: auto !important;
  }

  .ai-workspace-expanded :deep(.ai-panel-actions) {
    margin-left: auto;
  }
}
</style>
