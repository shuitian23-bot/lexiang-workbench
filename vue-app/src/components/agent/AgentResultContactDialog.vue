<template>
  <Teleport to="body">
    <dialog ref="dialog" class="result-contact-dialog" aria-labelledby="result-contact-title" aria-modal="true" @cancel.prevent="close">
      <form @submit.prevent="send">
        <header class="result-contact-header">
          <h2 id="result-contact-title">联系创建者</h2>
          <button type="button" class="result-contact-close" aria-label="关闭" :disabled="sending" @click="close">×</button>
        </header>

        <div class="result-contact-body">
          <dl class="result-contact-details">
            <div><dt>Skill 名称</dt><dd>{{ skillNames.join('、') || '未记录' }}</dd></div>
            <div>
              <dt>调用时间</dt>
              <dd>
                <time v-if="callTimeText" :datetime="callTimestamp || undefined">{{ callTimeText }}</time>
                <template v-else>未记录</template>
                <span v-if="callTimeText && usesResultTime" class="result-contact-context-note">（结果记录）</span>
              </dd>
            </div>
            <div><dt>反馈人 IT Code</dt><dd>{{ reporterItCode || '—' }}</dd></div>
            <template v-if="recipientReady && isDemoResultContacts">
              <div><dt>创建者</dt><dd>{{ visibleCreatorNames.join('、') }}</dd></div>
              <div><dt>管理员</dt><dd>{{ DEMO_RESULT_CONTACT_IDENTITIES.administrators.join('、') }}</dd></div>
            </template>
            <div v-else-if="recipientReady"><dt>收件人</dt><dd>{{ recipientLabel }}</dd></div>
            <div v-if="record"><dt>反馈类型</dt><dd>{{ resultContactCategoryLabel(record.category) }}</dd></div>
          </dl>

          <template v-if="record">
            <p role="status">{{ isDemoResultContacts
              ? '演示反馈已保存，可在使用数据看板的「Badcase 记录」查看。'
              : '反馈已提交，已记录到使用数据看板。' }}</p>
            <p class="result-contact-message">{{ record.message }}</p>
            <p v-if="record.expectedOutcome" class="result-contact-message">
              <b>期望结果</b> {{ record.expectedOutcome }}
            </p>
          </template>
          <template v-else-if="recipientReady">
            <p v-if="!creatorNames.length" class="result-contact-hint">暂未找到该结果的创建者，反馈将提交给工作台管理员。</p>
            <div class="result-contact-field">
              <label for="result-contact-category">反馈类型</label>
              <select id="result-contact-category" ref="categoryInput" v-model="category" required :disabled="sending">
                <option value="" disabled>请选择反馈类型</option>
                <option v-for="(label, value) in RESULT_CONTACT_CATEGORIES" :key="value" :value="value">{{ label }}</option>
              </select>
            </div>
            <div class="result-contact-field">
              <label for="result-contact-message">反馈内容</label>
              <textarea
                id="result-contact-message" v-model="message" rows="3"
                :maxlength="RESULT_CONTACT_MESSAGE_LIMIT" required :disabled="sending"
                placeholder="请描述具体问题或建议"
              ></textarea>
            </div>
            <div class="result-contact-field">
              <label for="result-contact-expectation">期望结果（选填）</label>
              <textarea
                id="result-contact-expectation" v-model="expectedOutcome" rows="2"
                :maxlength="RESULT_CONTACT_EXPECTED_OUTCOME_LIMIT" :disabled="sending"
                placeholder="你希望补充或调整什么？"
              ></textarea>
            </div>
            <label v-if="querySnapshot || responseSnapshot" class="result-contact-context">
              <input v-model="includeContext" type="checkbox" :disabled="sending">
              <span>{{ contextLabel }}</span>
            </label>
            <p class="result-contact-hint">{{ isDemoResultContacts
              ? '演示反馈仅保存在当前浏览器，可在使用数据看板的「Badcase 记录」查看。'
              : '反馈会同步给收件人，并记录在使用数据看板。' }}</p>
          </template>
          <p v-else-if="loading" role="status" class="result-contact-hint">正在查询收件人…</p>
          <p v-if="error" role="alert" class="result-contact-error">{{ error }}</p>
        </div>

        <footer class="result-contact-actions">
          <button type="button" class="btn btn-secondary" :disabled="sending" @click="close">{{ record || !recipientReady ? '关闭' : '取消' }}</button>
          <button v-if="record" type="button" class="btn btn-primary" :disabled="sending" @click="openContactRecords">查看 Badcase 记录</button>
          <button v-else-if="recipientReady" type="submit" class="btn btn-primary" :disabled="sending || !category || !message.trim()">
            {{ sending ? '提交中…' : submitLabel }}
          </button>
          <button v-else-if="!loading && !record" type="button" class="btn btn-primary" @click="lookup">重试</button>
        </footer>
      </form>
    </dialog>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import {
  DEMO_RESULT_CONTACT_IDENTITIES, isDemoResultContacts, loadResultContactRecipient, resultContactCategoryLabel, RESULT_CONTACT_CATEGORIES,
  RESULT_CONTACT_EXPECTED_OUTCOME_LIMIT, RESULT_CONTACT_MESSAGE_LIMIT, RESULT_CONTACT_QUERY_LIMIT, RESULT_CONTACT_RESPONSE_LIMIT,
  ResultContactError, submitResultContact,
  type ResultContactCategory, type ResultContactContext, type ResultContactRecord, type ResultContactTarget
} from '@/services/resultContacts'

const props = defineProps<{ target: ResultContactTarget }>()
const emit = defineEmits<{ close: [] }>()
const router = useRouter()
const app = useAppStore()
const dialog = ref<HTMLDialogElement | null>(null)
const categoryInput = ref<HTMLSelectElement | null>(null)
const category = ref<ResultContactCategory | ''>('')
const message = ref('')
const expectedOutcome = ref('')
const includeContext = ref(false)
const creatorNames = ref<string[]>([])
const record = ref<ResultContactRecord | null>(null)
const recipientContext = ref<ResultContactContext | null>(null)
const recipientReady = ref(false)
const loading = ref(false)
const sending = ref(false)
const error = ref('')
const lookupController = new AbortController()
const callTimeFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
})
const skillNames = computed(() => recipientContext.value?.skillNames.length
  ? recipientContext.value.skillNames
  : props.target.skillNames ?? [])
const callTimestamp = computed(() => props.target.calledAt || recipientContext.value?.calledAt)
const callTimeText = computed(() => {
  const time = Date.parse(callTimestamp.value ?? '')
  return Number.isFinite(time) ? callTimeFormat.format(time) : ''
})
const querySnapshot = computed(() => props.target.query?.trim().slice(0, RESULT_CONTACT_QUERY_LIMIT) || '')
const responseSnapshot = computed(() => props.target.response?.trim().slice(0, RESULT_CONTACT_RESPONSE_LIMIT) || '')
const contextLabel = computed(() => {
  const contents = [querySnapshot.value && '本轮提问', responseSnapshot.value && ' AI 回复'].filter(Boolean).join('和')
  const clipped = (props.target.query?.trim().length ?? 0) > RESULT_CONTACT_QUERY_LIMIT
    || (props.target.response?.trim().length ?? 0) > RESULT_CONTACT_RESPONSE_LIMIT
  return `附上${contents}${clipped ? '（部分内容）' : ''}`
})
const usesResultTime = computed(() => !props.target.calledAt && Boolean(recipientContext.value?.calledAt))
const reporterItCode = computed(() => isDemoResultContacts && app.user
  ? DEMO_RESULT_CONTACT_IDENTITIES.reporter
  : recipientContext.value?.reporterItCode || record.value?.senderName)

const visibleCreatorNames = computed(() => record.value?.creatorNames ?? creatorNames.value)
const recipientLabel = computed(() => [...visibleCreatorNames.value, '工作台管理员'].join('、'))
const submitLabel = computed(() => {
  if (isDemoResultContacts) return '保存演示反馈'
  return creatorNames.value.length ? '发送反馈' : '提交给管理员'
})

function close() {
  if (sending.value) return
  dialog.value?.close()
  emit('close')
}

function openContactRecords() {
  close()
  app.setActiveTempTab('')
  app.setActiveStaticTab('agent.usageDashboard')
  void router.push({ path: '/agent/usage-dashboard', query: { view: 'contacts' } })
}

async function lookup() {
  loading.value = true
  error.value = ''
  recipientReady.value = false
  try {
    const recipient = await loadResultContactRecipient(props.target, lookupController.signal)
    creatorNames.value = recipient.creatorNames
    record.value = recipient.record
    recipientContext.value = recipient.context ?? null
    recipientReady.value = true
    await nextTick()
    categoryInput.value?.focus()
  } catch {
    if (!lookupController.signal.aborted) error.value = '暂时无法查询收件人，请重试。'
  } finally {
    loading.value = false
  }
}

async function send() {
  const note = message.value.trim()
  const feedbackCategory = category.value
  if (!recipientReady.value || !feedbackCategory || !note || sending.value || record.value) return
  sending.value = true
  error.value = ''
  try {
    record.value = await submitResultContact(props.target, {
      category: feedbackCategory, message: note, expectedOutcome: expectedOutcome.value,
      ...(includeContext.value ? { query: querySnapshot.value, response: responseSnapshot.value } : {})
    }, creatorNames.value)
  } catch (failure) {
    if (failure instanceof ResultContactError && failure.status === 409) {
      await lookup()
      if (recipientReady.value && !record.value) error.value = '收件人有更新，请核对后重新提交。'
    } else {
      error.value = '反馈提交失败，请重试。'
    }
  } finally {
    sending.value = false
    await nextTick()
    if (record.value) dialog.value?.querySelector<HTMLElement>('.result-contact-actions button')?.focus()
    else categoryInput.value?.focus()
  }
}

onMounted(() => {
  dialog.value?.showModal()
  void lookup()
})
onBeforeUnmount(() => lookupController.abort())
</script>

<style scoped>
.result-contact-dialog {
  --result-contact-gutter: var(--space-6, 24px);
  box-sizing: border-box;
  width: min(480px, calc(100% - 32px));
  max-height: calc(100dvh - 32px);
  position: fixed;
  inset: 0;
  margin: auto;
  padding: 0;
  overflow: hidden;
  color: var(--color-text);
  background: var(--color-surface);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
}

.result-contact-dialog::backdrop { background: color-mix(in srgb, var(--color-text) 45%, transparent); }
.result-contact-dialog form { display: flex; flex-direction: column; max-height: calc(100dvh - 32px); }
.result-contact-body { display: grid; gap: var(--space-3, 12px); min-height: 0; padding: var(--space-5, 20px) var(--result-contact-gutter); overflow: auto; overscroll-behavior: contain; }
.result-contact-dialog h2 { margin: 0; font-size: var(--text-lg, 18px); }
.result-contact-dialog p { margin: 0; }
.result-contact-header,
.result-contact-actions { display: flex; flex: 0 0 auto; flex-wrap: wrap; align-items: center; gap: var(--space-2, 8px); justify-content: space-between; padding: var(--space-3, 12px) var(--result-contact-gutter); }
.result-contact-header { border-bottom: 1px solid var(--color-border-subtle); }
.result-contact-actions { justify-content: flex-end; border-top: 1px solid var(--color-border-subtle); }
.result-contact-close {
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  font-size: 20px;
}

.result-contact-details { display: grid; gap: 8px; margin: 0; font-size: 13px; }
.result-contact-details div { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 8px; }
.result-contact-details dt,
.result-contact-context-note,
.result-contact-hint { color: var(--color-text-secondary); }
.result-contact-details dd { margin: 0; overflow-wrap: anywhere; }
.result-contact-dialog label { font-size: 13px; font-weight: 600; }
.result-contact-field { display: grid; gap: 4px; }
.result-contact-context { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.result-contact-context input { accent-color: var(--color-primary); }
.result-contact-dialog :is(select, textarea) {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
}

.result-contact-dialog select { min-height: 36px; }
.result-contact-dialog textarea { resize: vertical; }

.result-contact-dialog :is(button, select, textarea):focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.result-contact-hint,
.result-contact-error { font-size: 12px; line-height: 1.5; }
.result-contact-error { color: var(--color-danger); }
.result-contact-message { white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 479px) {
  .result-contact-dialog { --result-contact-gutter: var(--space-4, 16px); }
  .result-contact-details div { grid-template-columns: auto minmax(0, 1fr); }
}
</style>
