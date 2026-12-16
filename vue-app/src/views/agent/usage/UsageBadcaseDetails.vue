<script setup lang="ts">
import { onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref } from 'vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import FilterField from '@/components/content/FilterField.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import { BADCASE_PRIORITY_ORDER, getBadcaseUrgency } from '@/domain/badcaseOverview'
import {
  getResultContact, updateResultContact, resultContactCategoryLabel, ResultContactError,
  RESULT_CONTACT_STATUSES,
  RESULT_CONTACT_ROOT_CAUSE_LIMIT, RESULT_CONTACT_RESOLUTION_LIMIT,
  type ResultContactDetail, type ResultContactHandling, type ResultContactPriority, type ResultContactRecord
} from '@/services/resultContacts'

const props = defineProps<{ id: string }>()
const emit = defineEmits<{ close: []; saved: [record: ResultContactRecord] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const record = ref<ResultContactDetail | null>(null)
const loading = ref(true)
const loadError = ref(false)
const saving = ref(false)
const saved = ref(false)
const conflict = ref(false)
const saveError = ref('')
const handling = reactive<Omit<ResultContactHandling, 'expectedUpdatedAt' | 'priority'>>({
  status: 'pending', rootCause: '', resolution: ''
})
const prioritySelection = ref<ResultContactPriority>('')
const manualPriorities = BADCASE_PRIORITY_ORDER.filter(priority => priority !== '')
const dateTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'medium'
})
let trigger: HTMLElement | null = null
let active = false
let loadRequest: AbortController | null = null

function formatTime(value: string | null | undefined) {
  const timestamp = value ? Date.parse(value) : NaN
  return Number.isFinite(timestamp) ? dateTime.format(timestamp) : '未记录'
}

function priorityChange(detail: ResultContactDetail, selection: ResultContactPriority): ResultContactPriority | undefined {
  if (selection === detail.priority) return undefined
  // Choosing the system-suggested level returns the record to system grading.
  return selection === detail.suggestedPriority ? '' : selection
}

function setRecord(detail: ResultContactDetail) {
  record.value = detail
  handling.status = detail.status
  handling.rootCause = detail.rootCause || ''
  prioritySelection.value = detail.priority
  handling.resolution = detail.resolution || ''
}

async function load() {
  loadRequest?.abort()
  const current = new AbortController()
  loadRequest = current
  loading.value = true
  loadError.value = false
  saveError.value = ''
  saved.value = false
  conflict.value = false
  try {
    const detail = await getResultContact(props.id, current.signal)
    if (!current.signal.aborted) setRecord(detail)
  } catch {
    if (!current.signal.aborted) loadError.value = true
  } finally {
    if (loadRequest === current) {
      loadRequest = null
      loading.value = false
    }
  }
}

async function save() {
  const detail = record.value
  if (!detail?.canManage || saving.value || conflict.value) return
  saving.value = true
  saved.value = false
  saveError.value = ''
  try {
    const priority = detail.canEditPriority ? priorityChange(detail, prioritySelection.value) : undefined
    const updated = await updateResultContact(props.id, {
      ...handling,
      ...(priority !== undefined ? { priority } : {}),
      expectedUpdatedAt: detail.updatedAt
    })
    if (!active) return
    setRecord({ ...detail, ...updated })
    saved.value = true
    emit('saved', updated)
  } catch (error) {
    if (!active) return
    conflict.value = error instanceof ResultContactError && error.status === 409
    saveError.value = conflict.value ? '其他人已更新这条记录，请重新读取后再修改。' : '处理记录保存失败，请重试。'
  } finally {
    if (active) saving.value = false
  }
}

function open() {
  if (!dialog.value || dialog.value.open) return
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  active = true
  dialog.value.showModal()
  void load()
}

function close(restoreFocus = true) {
  active = false
  loadRequest?.abort()
  loadRequest = null
  dialog.value?.close()
  if (restoreFocus && trigger?.isConnected && trigger.getClientRects().length) trigger.focus({ preventScroll: true })
  trigger = null
}

function requestClose() {
  if (!saving.value) emit('close')
}

onMounted(open)
onActivated(open)
onDeactivated(() => { close(false); emit('close') })
onBeforeUnmount(() => close())
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="badcase-detail" aria-labelledby="usage-badcase-title" @cancel.prevent="requestClose">
      <header class="badcase-detail-header">
        <div class="badcase-detail-title">
          <h2 id="usage-badcase-title">Badcase 详情</h2>
          <StatusTag v-if="record?.isExample" tone="info">演示样例</StatusTag>
        </div>
        <button type="button" class="btn btn-secondary" :disabled="saving" @click="requestClose">关闭</button>
      </header>
      <div class="badcase-detail-body">
        <FeedbackState v-if="loading" state="loading" title="正在读取 Badcase 详情" />
        <FeedbackState v-else-if="loadError" state="error" title="Badcase 详情暂时无法读取">
          <template #action><button type="button" class="btn btn-secondary" @click="load">重新读取</button></template>
        </FeedbackState>
        <template v-else-if="record">
          <dl class="badcase-detail-facts">
            <div><dt>Badcase 编号</dt><dd>{{ record.id }}</dd></div>
            <div><dt>Skill 名称</dt><dd>{{ record.skillNames.join('、') || '未记录' }}</dd></div>
            <div><dt>反馈时间</dt><dd>{{ formatTime(record.createdAt) }}</dd></div>
            <div>
              <dt>{{ record.callTimeSource === 'result' ? '结果返回时间' : '调用时间' }}</dt>
              <dd>{{ formatTime(record.callTimeSource === 'client' || record.callTimeSource === 'result' ? record.calledAt : null) }}</dd>
            </div>
            <div><dt>反馈人 IT Code</dt><dd>{{ record.senderName || '未记录' }}</dd></div>
            <div><dt>创建者</dt><dd>{{ record.creatorNames.join('、') || '未记录' }}</dd></div>
            <div><dt>管理员</dt><dd>{{ record.adminNames.join('、') || '未记录' }}</dd></div>
          </dl>
          <section class="badcase-detail-section">
            <SectionHeader title="反馈信息" :heading-level="3" />
            <dl class="badcase-detail-text">
              <div><dt>反馈类型</dt><dd>{{ resultContactCategoryLabel(record.category) }}</dd></div>
              <div><dt>反馈内容</dt><dd>{{ record.message }}</dd></div>
              <div><dt>期望结果</dt><dd>{{ record.expectedOutcome || '未记录' }}</dd></div>
              <div><dt>原始提问</dt><dd>{{ record.query || '未记录' }}</dd></div>
              <div><dt>助手回答</dt><dd>{{ record.response || '未记录' }}</dd></div>
            </dl>
          </section>
          <section class="badcase-detail-section">
            <SectionHeader title="处理记录" :heading-level="3" :description="record.updatedAt ? `最近更新 ${formatTime(record.updatedAt)}` : undefined" />
            <form class="badcase-handling" @submit.prevent="save" @input="saved = false">
              <div class="badcase-handling-fields">
                <FilterField v-if="record.canManage" label="处理状态">
                  <select v-model="handling.status" aria-label="处理状态" :disabled="saving || conflict">
                    <option v-for="(label, status) in RESULT_CONTACT_STATUSES" :key="status" :value="status">{{ label }}</option>
                  </select>
                </FilterField>
                <dl v-else class="badcase-detail-text">
                  <div><dt>处理状态</dt><dd>{{ RESULT_CONTACT_STATUSES[record.status] }}</dd></div>
                </dl>
                <div class="badcase-urgency-field">
                  <FilterField v-if="record.canManage && record.canEditPriority" label="紧急程度">
                    <select v-model="prioritySelection" aria-label="紧急程度" aria-describedby="usage-badcase-urgency-facts" :disabled="saving || conflict">
                      <option v-if="!record.priority" value="" disabled>{{ getBadcaseUrgency('').label }}</option>
                      <option v-for="priority in manualPriorities" :key="priority" :value="priority">{{ getBadcaseUrgency(priority).label }}</option>
                    </select>
                  </FilterField>
                  <span v-else class="badcase-urgency-label">紧急程度</span>
                  <dl id="usage-badcase-urgency-facts" class="badcase-urgency-facts">
                    <div>
                      <dt>当前生效</dt>
                      <dd><StatusTag :tone="getBadcaseUrgency(record.priority).tone">{{ getBadcaseUrgency(record.priority).label }}</StatusTag></dd>
                    </div>
                    <div>
                      <dt>来源</dt>
                      <dd>{{ record.prioritySource === 'system' ? '系统判断' : record.prioritySource === 'manual' ? '人工定级' : '未记录' }}</dd>
                    </div>
                    <div>
                      <dt>系统建议</dt>
                      <dd>{{ getBadcaseUrgency(record.suggestedPriority).label }}</dd>
                    </div>
                  </dl>
                </div>
              </div>
              <template v-if="record.canManage">
                <FilterField label="根因">
                  <textarea v-model="handling.rootCause" aria-label="根因" rows="2" :maxlength="RESULT_CONTACT_ROOT_CAUSE_LIMIT" :disabled="saving || conflict"></textarea>
                </FilterField>
                <FilterField label="处理结果">
                  <textarea v-model="handling.resolution" aria-label="处理结果" rows="3" :maxlength="RESULT_CONTACT_RESOLUTION_LIMIT" :disabled="saving || conflict"></textarea>
                </FilterField>
                <div class="badcase-handling-actions">
                  <p v-if="saveError" class="badcase-handling-error" role="alert">{{ saveError }}</p>
                  <p v-else-if="saved" role="status">处理记录已保存</p>
                  <button v-if="conflict" type="button" class="btn btn-primary" @click="load">重新读取</button>
                  <button v-else type="submit" class="btn btn-primary" :disabled="saving">{{ saving ? '保存中…' : '保存处理记录' }}</button>
                </div>
              </template>
              <dl v-else class="badcase-detail-text">
                <div><dt>根因</dt><dd>{{ record.rootCause || '未记录' }}</dd></div>
                <div><dt>处理结果</dt><dd>{{ record.resolution || '未记录' }}</dd></div>
              </dl>
            </form>
          </section>
        </template>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.badcase-detail {
  container-type: inline-size;
  box-sizing: border-box;
  width: min(760px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  margin: auto;
  padding: 0;
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: var(--font-body);
  font-size: var(--text-sm, 13px);
}
.badcase-detail::backdrop { background: var(--color-overlay, color-mix(in srgb, var(--color-text) 35%, transparent)); }
.badcase-detail-header {
  position: sticky;
  z-index: 1;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4, 16px);
  padding: var(--space-3, 12px) var(--space-6, 24px);
  border-bottom: 1px solid var(--color-border-subtle);
  background: var(--color-surface);
}
.badcase-detail-header h2 { margin: 0; font-size: var(--text-lg, 18px); }
.badcase-detail-title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2, 8px); }
.badcase-detail-body, .badcase-detail-section, .badcase-handling { display: grid; min-width: 0; gap: var(--space-4, 16px); }
.badcase-detail-body { padding: var(--space-5, 20px) var(--space-6, 24px); }
.badcase-detail-section { padding-top: var(--space-4, 16px); border-top: 1px solid var(--color-border-subtle); }
.badcase-detail-facts, .badcase-detail-text { display: grid; gap: var(--space-3, 12px); margin: 0; }
.badcase-detail-facts { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.badcase-detail-facts dt, .badcase-detail-text dt { color: var(--color-text-secondary); font-size: var(--text-xs, 12px); }
.badcase-detail-facts dd, .badcase-detail-text dd { margin: var(--space-1, 4px) 0 0; overflow-wrap: anywhere; }
.badcase-detail-text dd { white-space: pre-wrap; }
.badcase-handling-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4, 16px); }
.badcase-urgency-field { display: grid; min-width: 0; gap: var(--space-2, 8px); }
.badcase-urgency-label { color: var(--color-text-secondary); font-weight: 500; }
.badcase-urgency-facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1, 4px) var(--space-3, 12px);
  margin: 0;
  font-size: var(--text-xs, 12px);
}
.badcase-urgency-facts div { display: flex; align-items: center; gap: var(--space-1, 4px); }
.badcase-urgency-facts dt { color: var(--color-text-secondary); }
.badcase-urgency-facts dd { margin: 0; }
.badcase-handling textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: var(--space-2, 8px) var(--space-3, 12px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  resize: vertical;
}
.badcase-handling textarea:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.badcase-handling-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: var(--space-3, 12px); }
.badcase-handling-actions p { margin: 0 auto 0 0; }
.badcase-handling-error { color: var(--color-danger); }
@container (max-width: 719px) { .badcase-detail-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container (max-width: 479px) {
  .badcase-detail-facts, .badcase-handling-fields { grid-template-columns: 1fr; }
  .badcase-detail-body, .badcase-detail-header { padding-inline: var(--space-4, 16px); }
}
</style>
