<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import DataTable from '@/components/content/DataTable.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import FilterField from '@/components/content/FilterField.vue'
import FilterLayout from '@/components/content/FilterLayout.vue'
import FilterSelect from '@/components/content/FilterSelect.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import Pagination from '@/components/content/Pagination.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import { getBadcasePmGroups, getBadcaseUrgency } from '@/domain/badcaseOverview'
import {
  isDemoResultContacts, loadResultContacts, resultContactCategoryLabel,
  RESULT_CONTACT_STATUSES, RESULT_CONTACTS_UPDATED, type ResultContactRecord
} from '@/services/resultContacts'
import UsageBadcaseDetails from './UsageBadcaseDetails.vue'

const props = defineProps<{ pmId?: string }>()
const emit = defineEmits<{ 'select-pm': [id: string] }>()
const records = ref<Awaited<ReturnType<typeof loadResultContacts>>>([])
const loading = ref(true)
const loadError = ref(false)
const detailId = ref<string | null>(null)
const statusFilter = ref<'all' | keyof typeof RESULT_CONTACT_STATUSES>('all')
const page = ref(1)
const pageSize = 8
const pmOptions = computed(() => {
  const groups = new Map<string, string>()
  for (const record of records.value) {
    for (const { id, name } of getBadcasePmGroups(record.creatorNames)) {
      if (!groups.has(id)) groups.set(id, name)
    }
  }
  return [...groups].sort(([, first], [, second]) => first.localeCompare(second, 'zh-CN'))
})
const pmFilter = computed({
  get: () => pmOptions.value.some(([id]) => id === props.pmId) ? props.pmId || '' : '',
  set: value => emit('select-pm', value)
})
const filteredRecords = computed(() => records.value.filter(record =>
  (statusFilter.value === 'all' || (record.status ?? 'pending') === statusFilter.value)
  && (!pmFilter.value || getBadcasePmGroups(record.creatorNames).some(group => group.id === pmFilter.value))
))
const pageRows = computed(() => filteredRecords.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const statusTones = { pending: 'warning', processing: 'info', resolved: 'success' } as const
const columns = [
  { key: 'createdAt', label: '反馈时间', width: '150px' },
  { key: 'skillNames', label: 'Skill 名称', width: '180px' },
  { key: 'senderName', label: '反馈人 IT Code', width: '125px' },
  { key: 'creatorNames', label: '创建者', width: '120px' },
  { key: 'category', label: '反馈类型', width: '112px' },
  { key: 'message', label: '反馈内容', width: '220px' },
  { key: 'priority', label: '紧急程度', width: '116px' },
  { key: 'status', label: '处理状态', width: '95px' },
  { key: 'actions', label: '操作', width: '95px', align: 'right' as const },
]
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short'
})
let request: AbortController | null = null
let active = false

function formatTime(value: string) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timeFormat.format(timestamp) : '—'
}

function resetRecords() {
  request?.abort()
  request = null
  loading.value = true
  loadError.value = false
  records.value = []
  detailId.value = null
  page.value = 1
}

async function refresh() {
  request?.abort()
  const current = new AbortController()
  request = current
  loading.value = true
  loadError.value = false
  try {
    const result = await loadResultContacts(current.signal)
    if (current.signal.aborted) return
    if (!Array.isArray(result)) throw new TypeError('Invalid result contact records')
    records.value = [...result].sort((first, second) => {
      if (Boolean(first.isExample) !== Boolean(second.isExample)) return first.isExample ? 1 : -1
      return Date.parse(second.createdAt) - Date.parse(first.createdAt)
    })
    if (detailId.value && !records.value.some(record => record.id === detailId.value)) detailId.value = null
  } catch {
    if (!current.signal.aborted) loadError.value = true
  } finally {
    if (request === current) {
      request = null
      loading.value = false
    }
  }
}

function applySavedRecord(saved: ResultContactRecord) {
  records.value = records.value.map(record => record.id === saved.id ? saved : record)
}

function clearFilters() {
  statusFilter.value = 'all'
  if (props.pmId) emit('select-pm', '')
}

function refreshAfterFeedback(event: Event) {
  const savedId = event instanceof CustomEvent ? event.detail?.id : undefined
  if (!savedId || !records.value.some(record => record.id === savedId)) {
    clearFilters()
    page.value = 1
  }
  void refresh()
}

function refreshOnFocus() {
  if (!request) void refresh()
}

function activate() {
  if (active) return
  active = true
  window.addEventListener(RESULT_CONTACTS_UPDATED, refreshAfterFeedback)
  window.addEventListener('focus', refreshOnFocus)
  void refresh()
}

function deactivate() {
  if (!active) return
  active = false
  window.removeEventListener(RESULT_CONTACTS_UPDATED, refreshAfterFeedback)
  window.removeEventListener('focus', refreshOnFocus)
  resetRecords()
}

watch([statusFilter, pmFilter], () => { page.value = 1 })
watch(() => filteredRecords.value.length, total => { page.value = Math.min(page.value, Math.max(1, Math.ceil(total / pageSize))) })
onMounted(activate)
onActivated(activate)
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
</script>

<template>
  <FilterLayout
    v-if="records.length"
    as="div"
    class="standard-filter-controls"
    aria-label="Badcase 筛选"
    :live-values="{ pm: pmFilter, status: statusFilter }"
    :defaults="{ pm: '', status: 'all' }"
  >
    <FilterField label="处理人" layout="placeholder" group data-filter-condition data-filter-keys="pm" data-filter-name="处理人">
      <FilterSelect v-model="pmFilter" label="处理人">
        <option value="">全部</option>
        <option v-for="[id, name] in pmOptions" :key="id" :value="id">{{ name }}</option>
      </FilterSelect>
    </FilterField>
    <FilterField label="处理状态" layout="placeholder" group data-filter-condition data-filter-keys="status" data-filter-name="处理状态">
      <FilterSelect v-model="statusFilter" label="处理状态">
        <option value="all">全部</option>
        <option v-for="(label, status) in RESULT_CONTACT_STATUSES" :key="status" :value="status">{{ label }}</option>
      </FilterSelect>
    </FilterField>
    <template #actions>
      <button v-if="pmFilter || statusFilter !== 'all'" type="button" class="btn btn-secondary" @click="clearFilters">重置</button>
    </template>
  </FilterLayout>
  <ListSurface :aria-busy="loading">
    <template #toolbar>
      <SectionHeader
        :title="isDemoResultContacts ? '演示 Badcase 记录' : 'AI 助手 Badcase 记录'"
        :description="isDemoResultContacts ? '包含演示样例。提交或处理演示反馈，仅保存在当前浏览器。' : undefined"
      >
        <template v-if="records.length" #meta>共 {{ filteredRecords.length }} 条</template>
        <template #actions>
          <button type="button" class="btn btn-secondary" :disabled="loading" @click="refresh">刷新</button>
        </template>
      </SectionHeader>
    </template>
    <template v-if="!records.length">
      <FeedbackState v-if="loading" state="loading" title="正在读取 Badcase 记录" />
      <FeedbackState v-else-if="loadError" state="error" title="Badcase 记录暂时无法读取" description="请点击刷新重试。" />
      <FeedbackState v-else state="empty" :title="isDemoResultContacts ? '当前浏览器暂无演示记录' : '暂无 Badcase 记录'" />
    </template>
    <p v-if="loadError && records.length" class="contact-refresh-error" role="alert">暂时无法刷新，当前显示上次读取的记录。</p>
    <FeedbackState v-if="records.length && !pageRows.length" state="filtered-empty" :title="pmFilter ? '没有符合筛选条件的 Badcase' : '没有符合该状态的 Badcase'">
      <template #action><button type="button" class="btn btn-secondary" @click="clearFilters">清除筛选</button></template>
    </FeedbackState>
    <DataTable v-if="pageRows.length" :rows="pageRows" :columns="columns" row-key="id" caption="AI 助手 Badcase 记录">
      <template #cell-createdAt="{ row }"><time :datetime="row.createdAt">{{ formatTime(row.createdAt) }}</time></template>
      <template #cell-skillNames="{ row }">
        <div class="badcase-skill">
          <span class="contact-text">{{ row.skillNames?.join('、') || '未记录' }}</span>
          <StatusTag v-if="row.isExample" tone="info">演示样例</StatusTag>
        </div>
      </template>
      <template #cell-senderName="{ row }"><span class="contact-text">{{ row.senderName }}</span></template>
      <template #cell-creatorNames="{ row }"><span class="contact-text">{{ row.creatorNames.join('、') || '—' }}</span></template>
      <template #cell-category="{ row }">{{ resultContactCategoryLabel(row.category) }}</template>
      <template #cell-message="{ row }"><span class="contact-text badcase-preview">{{ row.message }}</span></template>
      <template #cell-priority="{ row }">
        <StatusTag :tone="getBadcaseUrgency(row.priority).tone">{{ getBadcaseUrgency(row.priority).label }}</StatusTag>
      </template>
      <template #cell-status="{ row }">
        <StatusTag :tone="statusTones[row.status ?? 'pending']">{{ RESULT_CONTACT_STATUSES[row.status ?? 'pending'] }}</StatusTag>
      </template>
      <template #cell-actions="{ row }">
        <button type="button" class="badcase-details-button" :aria-label="`查看详情 Badcase ${row.id}`" @click="detailId = row.id">查看详情</button>
      </template>
    </DataTable>
    <template v-if="filteredRecords.length > pageSize" #pagination>
      <Pagination v-model:page="page" :page-size="pageSize" :total="filteredRecords.length" :loading="loading" />
    </template>
    <UsageBadcaseDetails v-if="detailId" :key="detailId" :id="detailId" @close="detailId = null" @saved="applySavedRecord" />
  </ListSurface>
</template>

<style scoped>
.contact-text { overflow-wrap: anywhere; }
.badcase-skill { display: grid; justify-items: start; gap: var(--space-1, 4px); }
.badcase-preview { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.badcase-details-button { border: 0; padding: var(--space-1, 4px); background: transparent; color: var(--color-primary); font: inherit; white-space: nowrap; cursor: pointer; }
.badcase-details-button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.contact-refresh-error { margin: 0; padding: var(--space-3) var(--space-4); color: var(--color-danger); font-size: var(--text-sm); }
</style>
