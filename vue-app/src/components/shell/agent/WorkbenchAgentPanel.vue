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
      @new-conversation="aiStore.newConversation()"
      @open-history="openHistory"
      @toggle-workspace="aiStore.setWorkspaceExpanded(!workspaceExpanded)"
      @toggle-ai="aiStore.toggleOpen()"
    />

    <AgentMessageList
      :messages="messages"
      :loading="loading"
      :activity-items="activityItems"
      :current-page-id="route.meta?.pageId || ''"
      :conversation-id="aiStore.localConvId"
      @quick-send="quickSend"
      @open-report="openReportArtifact"
      @download-report="downloadReportArtifact"
      @run-action="runTaskAction"
    />

    <AgentComposer
      :input-text="aiStore.inputText"
      :attached-file="attachedFile"
      :attached-files="attachedFiles"
      :active-shortcut="activeShortcut"
      :shortcuts="shortcuts"
      :input-placeholder="inputPlaceholder"
      :queued-messages="queuedMessages"
      :queue-notice="queueNotice"
      :loading="loading"
      :shortcut-query="aiStore.shortcutQuery"
      @update-input="value => { aiStore.inputText = value }"
      @send="sendMsg"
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
      @click.self="closeHistory"
    >
      <div class="ai-conversation-panel" role="dialog" aria-label="AI 历史会话">
        <div class="ai-conversation-head">
          <div>
            <div class="ai-conversation-title">历史会话</div>
            <div class="ai-conversation-meta">查看、恢复或删除右侧 AI 助手的会话记录</div>
          </div>
          <div class="ai-conversation-actions">
            <button class="btn btn-primary" @click="doNewConversation">新开会话</button>
            <button class="agent-skill-modal-close" @click="closeHistory" title="关闭">×</button>
          </div>
        </div>
        <div class="ai-conversation-body">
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

const aiStore  = useAIStore()
const appStore = useAppStore()
const route    = useRoute()
const router   = useRouter()

const {
  open: aiOpen, workspaceExpanded, messages, loading, panelWidth,
  attachedFile, attachedFiles, activeShortcut, shortcuts, inputPlaceholder,
  queuedMessages, queueNotice, taskLogs, activityItems
} = storeToRefs(aiStore)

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
  aiStore.sendShortcut(label, route.meta?.pageId || '', { router, appStore })
}

function runTaskAction(action) {
  aiStore.runTaskAction(action, route.meta?.pageId || '', { router, appStore })
}

// ---- 历史对话 ----
const historyVisible = ref(false)
const historyList    = ref([])
const pendingDeleteId = ref('')
const lastDeletedConversation = ref(null)

function openHistory() {
  historyList.value = aiStore.loadConversations()
  pendingDeleteId.value = ''
  historyVisible.value = true
  modalBodyClass.add()
}

function closeHistory() {
  historyVisible.value = false
  modalBodyClass.remove()
}

function doNewConversation() {
  aiStore.newConversation()
  closeHistory()
}

function doRestore(id) {
  aiStore.restoreConversation(id)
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
  window.addEventListener('resize', _onWindowResize)
  aiStore.restoreState()
  aiStore.seedDemoReportCards(route.meta?.pageId || 'portal.home')
})

onBeforeUnmount(() => {
  window.clearTimeout(_layoutResizeTimer)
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
