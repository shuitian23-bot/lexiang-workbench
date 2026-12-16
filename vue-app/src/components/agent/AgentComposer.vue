<template>
  <div
    class="ai-input-area"
    id="ai-input-area"
    :class="{
      'has-file': hasAttachments,
      'is-roomy': roomy,
      'is-text-only': textOnly,
      'is-sending': loading,
      'has-queue': queuedMessages.length > 0
    }"
    @keydown.esc.exact="stopOnEscape"
  >
    <input
      v-if="!textOnly"
      type="file"
      id="ai-file-input"
      ref="fileInputEl"
      style="display:none"
      multiple
      accept=".txt,.md,.pdf,.docx,.xlsx,.csv,.json,image/*"
      @change="onFileSelected"
    />
    <div class="ai-input-combo">
      <div v-if="queuedMessages.length" class="ai-queue-list" id="ai-queue-list">
        <div class="ai-queue-list-head" :role="textOnly ? 'status' : undefined">排队中 · {{ queuedMessages.length }}</div>
        <div v-for="(item, index) in queuedMessages" :key="item.queueId" class="ai-queue-item" :title="item.userMsg">
          <span>{{ index + 1 }}</span>
          <b>{{ item.userMsg }}</b>
          <button
            v-if="textOnly"
            type="button"
            class="ai-queue-recall"
            :aria-label="`撤回第 ${index + 1} 条排队消息`"
            title="撤回到输入框"
            @click="$emit('recall', item.queueId)"
          >撤回</button>
        </div>
      </div>

      <div v-if="shortcuts.length" class="ai-scope-row" aria-label="选择提问范围">
        <button type="button" class="ai-scope-arrow left" id="ai-scope-left" aria-label="向左滚动项目标签" @click="scrollShortcuts(-1)">
          <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 5-5 5 5 5"/></svg>
        </button>
        <div class="ai-shortcuts" id="ai-shortcuts" role="toolbar" aria-label="快捷查询" ref="shortcutsEl">
          <button
            v-for="(label, idx) in shortcuts"
            :key="label"
            type="button"
            class="ai-shortcut"
            :data-ai-shortcut="idx"
            :title="shortcutQuery(label)"
            @click="$emit('send-shortcut', label)"
          >{{ label }}</button>
        </div>
        <button type="button" class="ai-scope-arrow right" id="ai-scope-right" aria-label="向右滚动项目标签" @click="scrollShortcuts(1)">
          <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 5 5 5-5 5"/></svg>
        </button>
        <select class="ai-scope-select" id="ai-scope-select" aria-label="选择提问范围" :value="activeShortcut" @change="e => $emit('send-shortcut', e.target.value)">
          <option v-for="label in shortcuts" :key="label">{{ label }}</option>
        </select>
      </div>

      <div v-if="hasAttachments" id="ai-file-preview" class="ai-file-preview" aria-label="已上传附件">
        <div class="ai-file-strip">
          <div
            v-for="(file, index) in attachmentItems"
            :key="`${file.name}-${index}`"
            class="ai-file-chip"
            :class="{ 'is-image': isImageFile(file) }"
            :title="file.name"
          >
            <button
              v-if="isImageFile(file)"
              type="button"
              class="ai-file-chip-main"
              aria-label="查看参考图"
              @click="openPreview(file)"
            >
              <span class="ai-file-thumb" aria-hidden="true">
                <img :src="file.dataUrl" :alt="file.name" />
              </span>
              <span class="ai-file-meta">
                <span class="ai-file-label">参考图</span>
                <span class="ai-file-name">{{ file.name }}</span>
              </span>
            </button>
            <span v-else class="ai-file-chip-main">
              <span class="ai-file-icon" aria-hidden="true">
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 10.5 11 7a2.2 2.2 0 1 1 3.1 3.1l-5 5a3.6 3.6 0 0 1-5.1-5.1l5.5-5.5"/></svg>
              </span>
              <span class="ai-file-meta">
                <span class="ai-file-label">附件</span>
                <span class="ai-file-name">{{ file.name }}</span>
              </span>
            </span>
            <button
              type="button"
              class="ai-file-clear"
              :aria-label="`移除附件 ${file.name}`"
              data-tooltip="移除附件"
              data-tooltip-placement="top"
              @click="$emit('clear-file', index)"
            >
              <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5"/></svg>
            </button>
          </div>
        </div>
      </div>

      <div class="ai-composer-box">
        <button v-if="!textOnly" type="button" class="ai-composer-action" @click="fileInputEl?.click()" data-tooltip="上传文件" data-tooltip-placement="top" aria-label="上传文件">
          <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 10.5 11 7a2.2 2.2 0 1 1 3.1 3.1l-5 5a3.6 3.6 0 0 1-5.1-5.1l5.5-5.5"/></svg>
        </button>
        <span v-if="contextLabel" class="ai-composer-context">{{ contextLabel }}</span>
        <textarea
          class="ai-input"
          id="ai-input"
          ref="inputEl"
          :value="inputText"
          :placeholder="inputPlaceholder"
          :aria-label="inputLabel || undefined"
          :aria-describedby="textOnly ? 'expert-composer-hint' : undefined"
          :rows="roomy ? 3 : 1"
          @input="onInput"
          @keydown.enter.exact="sendOnEnter"
        ></textarea>
        <span v-if="textOnly" id="expert-composer-hint" class="expert-composer-hint">
          <template v-if="loading">
            <span v-if="allowQueue">回车加入队列</span>
            <button
              v-if="!stopMode" type="button" class="ai-queue-recall"
              aria-label="停止当前回答" title="停止当前回答 (Esc)" @click="$emit('stop')"
            >停止回答</button>
            <span v-else>Esc 停止当前回答</span>
          </template>
          <template v-else>
            <span>回车发送</span>
            <span>Shift + 回车换行</span>
          </template>
        </span>
        <button
          class="ai-send"
          id="ai-send"
          :class="{ 'is-stop': stopMode }"
          :disabled="!loading && !canSend"
          @click="textOnly && stopMode ? $emit('stop') : $emit('send')"
          :data-tooltip="sendButtonTitle"
          data-tooltip-placement="top"
          data-tooltip-align="end"
          :aria-label="sendButtonTitle"
          :aria-disabled="(!loading && !canSend) ? 'true' : 'false'"
        >
          <svg v-if="stopMode" viewBox="0 0 20 20" width="15" height="15" fill="currentColor" aria-hidden="true">
            <rect x="5.2" y="5.2" width="9.6" height="9.6" rx="2.2"></rect>
          </svg>
          <svg v-else viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 16 3l-3.2 14-3.1-5.6L3 10z"/><path d="m9.7 11.4 3.8-4.8"/></svg>
        </button>
      </div>
    </div>
    <div v-if="!textOnly" class="ai-composer-hint ai-composer-footer" :class="{ 'has-queue': !!queueNotice }">
      <span class="ai-composer-footer__text"><template v-if="queueNotice">{{ queueNotice }}</template><template v-else>支持数据、报告、配置、知识库，<span class="ai-composer-footer__confirmation">写入前确认</span></template></span>
      <button type="button" class="ai-usage-notice-link" @click="$emit('show-usage-notice')">使用提示</button>
    </div>
  </div>

  <Teleport to="body">
    <div
      v-if="previewOpen && previewFile"
      class="ai-image-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-label="参考图预览"
      @click.self="previewOpen = false"
    >
      <div class="ai-image-preview-panel">
        <div class="ai-image-preview-head">
          <div>
            <span>参考图</span>
            <b>{{ previewFile.name }}</b>
          </div>
          <button type="button" title="关闭预览" aria-label="关闭预览" @click="previewOpen = false">×</button>
        </div>
        <div class="ai-image-preview-stage">
          <img :src="previewFile.dataUrl" :alt="previewFile.name" />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  inputText: { type: String, default: '' },
  attachedFile: { type: Object, default: null },
  attachedFiles: { type: Array, default: () => [] },
  activeShortcut: { type: String, default: '' },
  shortcuts: { type: Array, default: () => [] },
  inputPlaceholder: { type: String, default: '' },
  inputLabel: { type: String, default: '' },
  contextLabel: { type: String, default: '' },
  textOnly: { type: Boolean, default: false },
  roomy: { type: Boolean, default: false },
  allowQueue: { type: Boolean, default: true },
  queuedMessages: { type: Array, default: () => [] },
  queueNotice: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  shortcutQuery: { type: Function, required: true }
})

const emit = defineEmits(['update-input', 'send', 'stop', 'recall', 'send-shortcut', 'attach-file', 'clear-file', 'show-usage-notice'])

const inputEl = ref(null)
const fileInputEl = ref(null)
const shortcutsEl = ref(null)
const previewOpen = ref(false)
const previewFile = ref(null)

const attachmentItems = computed(() => {
  if (props.textOnly) return []
  if (props.attachedFiles?.length) return props.attachedFiles
  return props.attachedFile ? [props.attachedFile] : []
})
const hasAttachments = computed(() => attachmentItems.value.length > 0)
const canSend = computed(() => !!props.inputText.trim() || hasAttachments.value)
const stopMode = computed(() => props.loading && (!props.allowQueue || !canSend.value))
const sendButtonTitle = computed(() => {
  if (stopMode.value) return '停止当前回答'
  if (props.loading) return '加入队列'
  return canSend.value ? '发送' : '请输入内容后发送'
})

watch([() => props.inputText, () => props.roomy], () => nextTick(autoResize))
watch(attachmentItems, (files) => {
  previewOpen.value = false
  if (previewFile.value && !files.includes(previewFile.value)) previewFile.value = null
})

function focusInput() {
  inputEl.value?.focus()
}

defineExpose({ focusInput })

function sendOnEnter(event) {
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if ((props.textOnly && !canSend.value) || (props.loading && !props.allowQueue)) return
  emit('send')
}

function stopOnEscape(event) {
  if (!props.textOnly || !props.loading || event.isComposing || event.keyCode === 229 || event.repeat) return
  event.preventDefault()
  event.stopPropagation()
  emit('stop')
}

function onInput(event) {
  emit('update-input', event.target.value)
  autoResize()
}

function autoResize() {
  const el = inputEl.value
  if (!el) return
  const maxHeight = Number.parseFloat(getComputedStyle(el).maxHeight) || 76
  el.style.height = 'auto'
  const nextHeight = Math.min(el.scrollHeight, maxHeight)
  el.style.height = nextHeight + 'px'
  el.classList.toggle('is-scrollable', el.scrollHeight > maxHeight)
}

function scrollShortcuts(dir) {
  const el = shortcutsEl.value
  if (!el) return
  el.scrollBy({ left: dir * 80, behavior: 'smooth' })
}

async function onFileSelected(e) {
  const files = Array.from(e.target.files || [])
  if (!files.length) return
  e.target.value = ''
  for (const file of files) {
    emit('attach-file', await normalizeFile(file))
  }
}

async function normalizeFile(file) {
  if (file.type.startsWith('image/')) {
    const dataUrl = await readFileAsDataUrl(file)
    return {
      name: file.name,
      type: file.type,
      dataUrl,
      isImage: true,
      text: `参考图：${file.name}\n\n用户上传了一张参考图，请结合图像内容和当前页面上下文分析。`
    }
  }
  try {
    const text = await file.text()
    return { name: file.name, type: file.type, text: `附件：${file.name}\n\n${text}` }
  } catch {
    return { name: file.name, type: file.type, text: `附件：${file.name}` }
  }
}

function isImageFile(file) {
  return !!file?.isImage && !!file?.dataUrl
}

function openPreview(file) {
  previewFile.value = file
  previewOpen.value = true
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
</script>

<style scoped>
#ai-input-area.is-roomy .ai-input {
  min-height: 84px !important;
  max-height: 168px !important;
  overflow-y: auto;
}

@container (max-width: 479px) {
  #ai-input-area.is-roomy .ai-input {
    min-height: 64px !important;
    max-height: 136px !important;
  }
}

.ai-composer-context {
  flex: none;
  margin-inline-start: var(--space-2, 8px);
  padding: var(--space-1, 4px) var(--space-2, 8px);
  border-radius: var(--radius-md, 8px);
  background: var(--color-primary-subtle);
  color: var(--color-primary);
  font-size: var(--text-xs, 12px);
  white-space: nowrap;
}

#ai-input-area.is-text-only .ai-composer-box {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  row-gap: var(--space-1, 4px);
}

#ai-input-area.is-text-only .ai-input {
  grid-area: 1 / 1 / 2 / -1;
  min-width: 0;
  width: 100%;
  padding-inline: var(--space-2, 8px) !important;
}

.expert-composer-hint {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0 var(--space-3, 12px);
  grid-column: 2;
  color: var(--color-text-secondary);
  font-size: var(--text-xs, 12px);
}

@container (max-width: 479px) {
  .expert-composer-hint > span { display: none; }
  .ai-composer-context { max-width: 52cqw; overflow: hidden; text-overflow: ellipsis; }
}

#ai-input-area.is-text-only .ai-queue-list {
  max-height: min(124px, 16vh);
  overflow: auto;
  overscroll-behavior: contain;
}

#ai-input-area.is-text-only .ai-queue-item {
  grid-template-columns: 18px minmax(0, 1fr) auto !important;
  align-items: center !important;
  flex: none;
}

#ai-input-area.is-text-only .ai-queue-item b {
  overflow-wrap: anywhere;
  -webkit-line-clamp: 1 !important;
}

.ai-queue-recall {
  padding: var(--space-1, 4px) var(--space-2, 8px);
  border: 0;
  border-radius: var(--radius-sm, 4px);
  background: transparent;
  color: var(--color-primary);
  font: inherit;
  cursor: pointer;
}

.ai-queue-recall:hover,
.ai-queue-recall:focus-visible {
  background: var(--color-primary-subtle);
}

.ai-composer-hint.ai-composer-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: 4px 8px;
  margin-top: 8px;
  padding: 0 4px;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs, 12px);
  line-height: 1.5;
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  text-align: center;
}
.ai-composer-footer__text { min-width: 0; overflow-wrap: anywhere; }
.ai-composer-footer__confirmation { display: inline-block; }
.ai-usage-notice-link {
  flex: none;
  border: 0;
  background: transparent;
  padding: 0;
  margin: 0;
  font: inherit;
  color: var(--color-primary);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 3px;
  white-space: nowrap;
  cursor: pointer;
}
.ai-usage-notice-link:hover { color: var(--color-primary-hover); }
.ai-usage-notice-link:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 3px; border-radius: 4px; }

/* Keep the composer as one shared group while making its editable row read as active. */
:global(html[data-product="leaibot"] body:not(.dark-mode) .ai-composer-box) {
  background: var(--color-surface) !important;
}

.ai-input {
  color: var(--color-text);
  caret-color: var(--color-primary);
}

.ai-input::placeholder {
  color: var(--color-text-tertiary);
  opacity: 1;
}

.ai-composer-action {
  color: var(--color-text-secondary);
}

.ai-input:disabled {
  color: var(--color-text-disabled);
  cursor: not-allowed;
}
</style>
