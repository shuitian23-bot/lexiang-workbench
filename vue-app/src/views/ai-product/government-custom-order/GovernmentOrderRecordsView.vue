<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import Pagination from '@/components/content/Pagination.vue'
import SectionCard from '@/views/ai-product/primitives/SectionCard.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import CustomizationPreview from './CustomizationPreview.vue'
import CatalogFilters, { type CatalogField } from '../private-customization/CatalogFilters.vue'
import OrderLookupFilter from './OrderLookupFilter.vue'
import { fonts, formatDateTime, money, options, type Art, type ImageOption } from './configuration'
import { fa, hasOrderDraft, listingLabels, listingState, listingTime, loadOrderRecords, mall, operator, productGroup, reviewLabels, updateOrders, type OrderRecord } from './previewStorage'

const props = defineProps<{ mode: 'review' | 'list'; recordId: string }>()
const route = useRoute()
const router = useRouter()
const isReview = computed(() => props.mode === 'review')
const pageTitle = computed(() => isReview.value ? '政企私定审核' : '政企私定列表')
const statusLabel = computed(() => isReview.value ? '审核状态' : '状态')
const filterFields = computed<CatalogField[]>(() => [
  { key: 'mall', label: '商城', readonlyValue: mall },
  { key: 'status', label: statusLabel.value, options: Object.entries(isReview.value ? reviewLabels : listingLabels)
    .map(([value, label]) => ({ value, label })) },
  { key: 'fa', label: 'FA' }, { key: 'productGroup', label: '产品组' },
  { key: 'code', label: '商品 Code' }, { key: 'lenovoId', label: 'LenovoID' }, { key: 'customer', label: '企业名称' }
])
const filters = () => ({ status: '', code: '', lenovoId: '', customer: '', fa: '', productGroup: '' })
const form = ref(filters())
const applied = ref(filters())
const records = shallowRef<OrderRecord[]>([])
const clock = ref(Date.now())
let timer: number | undefined
const recordFa = (record: OrderRecord) => record.snapshot.product?.fa || fa
const recordGroup = (record: OrderRecord) => record.snapshot.product?.group || productGroup
const faOptions = computed(() => [...new Set([fa, '政企行业FA', '大客户业务FA', ...records.value.map(recordFa)])])
const groupOptions = computed(() => [...new Set([productGroup, 'ThinkBook产品组', 'ThinkCentre产品组', ...records.value.map(recordGroup)])])
const busy = ref(false)
const loading = ref(true)
const draftAvailable = ref(false)
const loadError = ref(false)
const message = ref('')
const actionError = ref('')
const checked = ref<string[]>([])
const page = ref(1)
const pageSize = 10
const detail = computed(() => records.value.find(item => item.id === props.recordId))
const detailOptions = computed(() => options.filter(option => detail.value?.snapshot.selected.includes(option.id)))
const detailImages = shallowRef<Partial<Record<ImageOption, Art>>>({})

const filtered = computed(() => records.value.filter(record => {
  const values = {
    status: isReview.value ? record.status : listingState(record, clock.value),
    code: record.snapshot.product?.code || '',
    lenovoId: record.snapshot.lenovoId || '',
    customer: record.snapshot.customer,
    fa: recordFa(record),
    productGroup: recordGroup(record)
  }
  return Object.entries(applied.value).every(([key, term]) => {
    const value = values[key as keyof typeof values]
    return ['status', 'fa', 'productGroup'].includes(key) ? !term || term === value :
      value.toLowerCase().includes(term.trim().toLowerCase())
  })
}))
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize)))
const rows = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const showRows = computed(() => !loading.value && !loadError.value && rows.value.length > 0)
const allChecked = computed(() => rows.value.length > 0 && rows.value.every(row => checked.value.includes(row.id)))
const selectedRows = computed(() => rows.value.filter(row => checked.value.includes(row.id)))
const anyPending = computed(() => selectedRows.value.some(row => row.status === 'pending'))
const anyEnableable = computed(() => selectedRows.value.some(row => !['enabled', 'expired'].includes(listingState(row, clock.value))))
const anyDisableable = computed(() => selectedRows.value.some(row => listingState(row, clock.value) !== 'disabled'))
const submissionNotice = computed(() => {
  if (isReview.value || props.recordId) return ''
  if (records.value.some(row => row.id === route.query.edited)) return '已保存修改。'
  return records.value.some(row => row.id === route.query.submitted) ? '已提交，审核状态为待审核。' : ''
})
watch(pageCount, total => { page.value = Math.min(page.value, total) })

function statusText(record: OrderRecord) {
  return isReview.value ? reviewLabels[record.status] : listingLabels[listingState(record, clock.value)]
}

function statusTone(record: OrderRecord) {
  if (isReview.value) return record.status === 'approved' ? 'success' : record.status === 'pending' ? 'warning' : 'danger'
  const status = listingState(record, clock.value)
  return status === 'enabled' ? 'success' : status === 'expired' ? 'warning' : status === 'new' ? 'info' : 'neutral'
}

function configurationLines({ snapshot }: OrderRecord) {
  return options.filter(option => snapshot.selected.includes(option.id)).map(option => {
    const content = option.id === 'engrave'
      ? [snapshot.engraving, fonts.find(font => font.value === snapshot.font)?.label].filter(Boolean).join(' · ')
      : snapshot.artwork[option.id]?.name
    return content ? `${option.label}：${content}` : option.label
  })
}

async function loadRecords() {
  loading.value = true
  loadError.value = false
  try {
    const [savedRecords, draft] = await Promise.all([loadOrderRecords(), isReview.value ? false : hasOrderDraft()])
    draftAvailable.value = draft
    records.value = savedRecords.sort((first, second) => second.submittedAt.localeCompare(first.submittedAt))
    page.value = Math.min(page.value, pageCount.value)
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function query() {
  applied.value = { ...form.value }
  page.value = 1
  checked.value = []
}

function reset() {
  form.value = filters()
  query()
}

function goPage(number: number) {
  page.value = number
  checked.value = []
}

function toggleAll(event: Event) {
  checked.value = (event.target as HTMLInputElement).checked ? rows.value.map(row => row.id) : []
}

function openDetail(record: OrderRecord) {
  router.push({ name: isReview.value ? 'government-order-review' : 'government-order-list-detail', params: { recordId: record.id } })
}

function backToList() {
  if (isReview.value) router.push({ name: 'government-order-review', params: { recordId: '' } })
  else router.push({ name: 'government-order-list' })
}

function productHref(record: OrderRecord) {
  return router.resolve({ name: 'government-exclusive-product', params: { previewId: record.id } }).href
}

async function act(ids: string[], action: Parameters<typeof updateOrders>[1]) {
  busy.value = true
  message.value = ''
  actionError.value = ''
  try {
    const count = await updateOrders(ids, action)
    const labels = { approved: '通过审核', rejected: '驳回', enabled: '启用', disabled: '停用' }
    message.value = count ? `已${labels[action]} ${count} 条记录。` : '当前记录状态已更新，请重新选择。'
    checked.value = []
    await loadRecords()
  } catch {
    actionError.value = '操作失败，请重试。'
  } finally {
    busy.value = false
  }
}

function stopClock() {
  window.clearInterval(timer)
}
onActivated(() => {
  clock.value = Date.now()
  if (!isReview.value) timer = window.setInterval(() => { clock.value = Date.now() }, 1000)
  void loadRecords()
})
onBeforeUnmount(stopClock)
onDeactivated(() => {
  stopClock()
  checked.value = []
  if (props.recordId) records.value = []
})

watch(detail, (record, _, onCleanup) => {
  const images: Partial<Record<ImageOption, Art>> = {}
  for (const kind of ['cover', 'boot'] as const) {
    const image = record?.snapshot.artwork[kind]
    if (image) images[kind] = { name: image.name, position: image.position, url: URL.createObjectURL(image.file) }
  }
  detailImages.value = images
  onCleanup(() => Object.values(images).forEach(image => URL.revokeObjectURL(image.url)))
})
</script>

<template>
  <div class="records-page">
    <template v-if="recordId">
      <ContentPageHeader title="政企私定下单详情">
        <template #actions><ActionButton @click="backToList">返回列表</ActionButton></template>
      </ContentPageHeader>
      <SectionCard v-if="detail">
        <template #header><SectionHeader title="商品与客户信息" /></template>
        <dl class="record-details">
          <div><dt>商品名称</dt><dd>{{ detail.snapshot.product?.name || '—' }}</dd></div>
          <div><dt>商品 Code</dt><dd>{{ detail.snapshot.product?.code || '—' }}</dd></div>
          <div><dt>商品配置</dt><dd>{{ detail.snapshot.product?.specs || '—' }}</dd></div>
          <div><dt>销售价</dt><dd>{{ detail.snapshot.product ? money(detail.snapshot.product.price) : '—' }}</dd></div>
          <div><dt>商城</dt><dd>{{ mall }}</dd></div>
          <div><dt>LenovoID</dt><dd>{{ detail.snapshot.lenovoId || '—' }}</dd></div>
          <div><dt>企业名称</dt><dd>{{ detail.snapshot.customer || '未匹配' }}</dd></div>
          <div><dt>FA</dt><dd>{{ recordFa(detail) }}</dd></div>
          <div><dt>产品组</dt><dd>{{ recordGroup(detail) }}</dd></div>
          <div><dt>页面开始时间</dt><dd>{{ formatDateTime(detail.snapshot.startsAt) }}</dd></div>
          <div><dt>页面结束时间</dt><dd>{{ formatDateTime(detail.snapshot.expiresAt) }}</dd></div>
          <div><dt>提交时间</dt><dd>{{ formatDateTime(detail.submittedAt) }}</dd></div>
          <div><dt>操作人</dt><dd>{{ operator }}</dd></div>
          <div><dt>审核状态</dt><dd><StatusTag :tone="detail.status === 'approved' ? 'success' : detail.status === 'pending' ? 'warning' : 'danger'">{{ reviewLabels[detail.status] }}</StatusTag></dd></div>
          <div v-if="!isReview"><dt>状态</dt><dd><StatusTag :tone="statusTone(detail)">{{ statusText(detail) }}</StatusTag></dd></div>
        </dl>
      </SectionCard>
      <SectionCard v-if="detail">
        <template #header><SectionHeader title="私定配置" /></template>
        <div class="detail-options">
          <div v-for="option in detailOptions" :key="option.id" class="option-effect">
            <h3>{{ option.label }}</h3>
            <p v-if="option.id === 'engrave'">{{ detail.snapshot.engraving }} · {{ fonts.find(item => item.value === detail?.snapshot.font)?.label }}</p>
            <p v-else>{{ detailImages[option.id]?.name || '—' }}</p>
            <CustomizationPreview v-if="option.id === 'engrave'" kind="engrave" :engraving="detail.snapshot.engraving" :font="detail.snapshot.font" />
            <CustomizationPreview v-else :kind="option.id" :art="detailImages[option.id]" />
          </div>
        </div>
        <template v-if="detail.status === 'pending' || detail.status === 'approved'" #footer>
          <div class="toolbar-actions">
            <RouterLink v-if="!isReview && detail.status === 'pending'" class="detail-link" :to="{ name: 'government-order-review', params: { recordId: detail.id } }">进入审核</RouterLink>
            <template v-if="isReview && detail.status === 'pending'">
              <ActionButton :disabled="busy" @click="act([detail.id], 'rejected')">审批驳回</ActionButton>
              <ActionButton variant="primary" :disabled="busy" @click="act([detail.id], 'approved')">审批通过</ActionButton>
            </template>
            <a v-if="detail.status === 'approved'" class="detail-link" :href="productHref(detail)" target="_blank" rel="noopener">打开专属商品详情</a>
          </div>
        </template>
      </SectionCard>
      <SectionCard v-else><p class="state">{{ loading ? '正在加载记录…' : loadError ? '无法读取本地记录。' : '未找到这条私定记录。' }}</p></SectionCard>
    </template>
    <template v-else>
      <ContentPageHeader :title="pageTitle" :description="isReview ? '核对销售提交的专属方案，处理待审核记录。' : '查询私定记录，维护启停状态和有效期。'" />
      <CatalogFilters v-model="form" :fields="filterFields" v-model:applied="applied" @query="query" @reset="reset" @remove="goPage(1)">
        <template #field-fa>
          <OrderLookupFilter v-model="form.fa" label="FA" :options="faOptions" />
        </template>
        <template #field-productGroup>
          <OrderLookupFilter v-model="form.productGroup" label="产品组" :options="groupOptions" />
        </template>
      </CatalogFilters>

      <ListSurface>
        <template #toolbar>
          <div class="record-toolbar">
            <span>共 {{ filtered.length }} 条<span v-if="checked.length">，已选 {{ checked.length }} 条</span></span>
            <div class="toolbar-actions">
              <template v-if="isReview">
                <ActionButton :disabled="busy || selectedRows.length !== 1 || !anyPending" @click="openDetail(selectedRows[0])">审核</ActionButton>
                <ActionButton variant="primary" :disabled="busy || !anyPending" @click="act(checked, 'approved')">批量通过</ActionButton>
              </template>
              <template v-else>
                <ActionButton :disabled="busy || !anyEnableable" @click="act(checked, 'enabled')">启用</ActionButton>
                <ActionButton :disabled="busy || !anyDisableable" @click="act(checked, 'disabled')">停用</ActionButton>
                <ActionButton :disabled="busy || selectedRows.length !== 1" @click="router.push({ name: 'government-order-edit', params: { recordId: selectedRows[0].id } })">编辑</ActionButton>
              </template>
              <ActionButton :disabled="selectedRows.length !== 1" @click="openDetail(selectedRows[0])">详情</ActionButton>
              <ActionButton v-if="!isReview && draftAvailable" @click="router.push({ name: 'government-order-draft' })">继续草稿</ActionButton>
              <ActionButton v-if="!isReview" variant="primary" @click="router.push({ name: 'government-order-new' })">新建</ActionButton>
            </div>
          </div>
        </template>
        <div class="table-scroll" role="region" :aria-label="pageTitle" tabindex="0">
          <table :aria-busy="loading">
            <thead><tr>
              <th scope="col"><input type="checkbox" aria-label="选择当前页全部记录" :checked="allChecked && showRows" :disabled="!showRows" @change="toggleAll" /></th>
              <th scope="col">商品 Code</th><th scope="col">销售价</th><th scope="col">私定配置</th>
              <th scope="col">LenovoID</th><th scope="col">企业名称</th><th scope="col">{{ statusLabel }}</th>
              <th v-if="!isReview" scope="col">启停时间</th><th v-if="!isReview" scope="col">更新时间</th>
              <th scope="col">FA</th><th scope="col">产品组</th><th scope="col">商品名称</th>
              <th scope="col">定制时效</th><th scope="col">操作人</th>
            </tr></thead>
            <tbody v-if="showRows"><tr v-for="record in rows" :key="record.id" @click="openDetail(record)">
              <td @click.stop><input v-model="checked" type="checkbox" :value="record.id" :aria-label="`选择 ${record.snapshot.product?.code} ${formatDateTime(record.submittedAt)}`" /></td>
              <td><button class="code-link" type="button" @click.stop="openDetail(record)">{{ record.snapshot.product?.code || '查看详情' }}</button></td>
              <td>{{ record.snapshot.product ? money(record.snapshot.product.price) : '—' }}</td>
              <td class="configuration-cell"><div v-for="line in configurationLines(record)" :key="line">{{ line }}</div><span v-if="!record.snapshot.selected.length">未配置</span></td><td>{{ record.snapshot.lenovoId || '—' }}</td>
              <td>{{ record.snapshot.customer || '未匹配' }}</td>
              <td><StatusTag :tone="statusTone(record)">{{ statusText(record) }}</StatusTag></td>
              <td v-if="!isReview">{{ formatDateTime(listingTime(record)) }}</td>
              <td v-if="!isReview">{{ formatDateTime(record.updatedAt) }}</td>
              <td>{{ recordFa(record) }}</td><td>{{ recordGroup(record) }}</td><td>{{ record.snapshot.product?.name || '—' }}</td>
              <td><div>{{ formatDateTime(record.snapshot.startsAt) }}</div><div>至 {{ formatDateTime(record.snapshot.expiresAt) }}</div></td>
              <td>{{ operator }}</td>
            </tr></tbody>
          </table>
        </div>
        <FeedbackState
          v-if="!showRows"
          :state="loading ? 'loading' : loadError ? 'error' : records.length ? 'filtered-empty' : 'empty'"
          :title="loading ? '正在读取私定记录' : loadError ? '无法读取私定记录' : records.length ? '没有符合条件的私定记录' : '暂无私定记录'"
        >
          <template v-if="loadError" #action><button type="button" class="btn btn-secondary" @click="loadRecords">重试</button></template>
        </FeedbackState>
        <template v-if="showRows && pageCount > 1" #pagination>
          <Pagination :page="page" :page-size="pageSize" :total="filtered.length" @update:page="goPage" />
        </template>
      </ListSurface>
    </template>
    <p v-if="actionError" class="notice error" role="alert">{{ actionError }}</p>
    <p v-else-if="message || submissionNotice" class="notice" role="status">{{ message || submissionNotice }}</p>
  </div>
</template>

<style scoped>
.records-page { display: grid; gap: var(--space-4, 16px); min-width: 0; container-type: inline-size; }
.toolbar-actions, .record-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.toolbar-actions { margin-inline-start: auto; justify-content: flex-end; }
.record-toolbar { justify-content: space-between; font-size: 13px; }
.table-scroll { overflow-x: auto; }
.table-scroll table { width: 100%; border-collapse: collapse; color: var(--color-text); font-size: 13px; }
.table-scroll th, .table-scroll td { padding: 12px 12px; border-bottom: 1px solid var(--color-border-subtle); text-align: left; white-space: nowrap; }
.table-scroll th { background: var(--color-bg-subtle); color: var(--color-text-secondary); font-size: 12px; font-weight: 500; }
.table-scroll td { height: 48px; }
.table-scroll td.configuration-cell { min-width: 14em; max-width: 24em; white-space: normal; overflow-wrap: anywhere; }
.table-scroll tbody tr { cursor: pointer; }
.table-scroll tbody tr:last-child td { border-bottom: 0; }
.table-scroll tbody tr:hover { background: var(--color-bg-subtle); }
.table-scroll input { width: 15px; height: 15px; accent-color: var(--color-primary); box-shadow: none; }
.code-link, .detail-link { padding: 0; border: 0; background: transparent; color: var(--color-primary); font: inherit; cursor: pointer; }
.code-link:hover, .detail-link:hover { text-decoration: underline; }
.record-details, .detail-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 0; }
.record-details dt, .option-effect p { color: var(--color-text-secondary); font-size: 12px; }
.record-details dd { margin: 4px 0 0; overflow-wrap: anywhere; }
.option-effect { min-width: 0; padding: 12px; border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); }
.option-effect h3, .option-effect p { margin: 0 0 8px; }
.option-effect h3 { font-size: 14px; }
.state, .notice { margin: 0; padding: 12px 16px; color: var(--color-text-secondary); font-size: 13px; }
.state { display: grid; min-height: 112px; justify-items: center; align-content: center; gap: 8px; }
.notice { border-radius: var(--radius-md); background: var(--color-primary-subtle); color: var(--color-primary); }
.notice.error { background: var(--color-danger-subtle); color: var(--color-danger); }
@container (width < 1040px) {
  .record-details, .detail-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filters:not(.expanded) .filter-controls > :nth-child(n+5) { display: none; }
}
@container (width < 720px) {
  .record-details, .detail-options { grid-template-columns: minmax(0, 1fr); }
  .filters:not(.expanded) .filter-controls > :nth-child(n+3) { display: none; }
}
</style>
