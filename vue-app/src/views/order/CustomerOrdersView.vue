<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import ContentTabs from '@/components/content/ContentTabs.vue'
import DataTable from '@/components/content/DataTable.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import FilterField from '@/components/content/FilterField.vue'
import FilterSelect from '@/components/content/FilterSelect.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import Pagination from '@/components/content/Pagination.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import { CUSTOMER_ORDERS, CUSTOMER_ORDER_TABS, canDownloadCustomerOrderContract, customerOrderFieldsForTab, createCustomerOrderFilters, normalizeCustomerOrderTab, queryCustomerOrders } from '@/services/customerOrders'
import { showWorkbenchToast } from '@/services/toast'
import { useAppStore } from '@/stores/app'
import { downloadTextFile } from '@/utils/download'

type CustomerOrder = (typeof CUSTOMER_ORDERS)[number]
type CustomerOrderTab = (typeof CUSTOMER_ORDER_TABS)[number]['key']
type OrderFilters = {
  number: string
  name: string
  verificationStatus: string
  customerType: string
  orderType: string
  orderStart: string
  orderEnd: string
  verificationStart: string
  verificationEnd: string
}

const PAGE_ID = 'sales.customerOrders'
const PAGE_SIZE = 6
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const remindedOrders = ref(new Set<string>())
const currentPage = ref(1)

const isTab = (value: unknown): value is CustomerOrderTab => CUSTOMER_ORDER_TABS.some(tab => tab.key === value)
const activeTab = ref<CustomerOrderTab>(normalizeCustomerOrderTab(route.query.tab) as CustomerOrderTab)

const filtersForTab = (tab: CustomerOrderTab) => createCustomerOrderFilters(tab)
function linkedOrderNo(value: unknown) {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first.trim() : ''
}
const initialFilters = { ...filtersForTab(activeTab.value), number: linkedOrderNo(route.query.orderNo) }
const draftFilters = reactive<OrderFilters>({ ...initialFilters })
const appliedFilters = ref<OrderFilters>({ ...initialFilters })
const result = computed(() => queryCustomerOrders({
  tab: activeTab.value,
  filters: appliedFilters.value,
  page: currentPage.value,
  pageSize: PAGE_SIZE
}))
const hasAppliedFilters = computed(() => {
  const defaults = filtersForTab(activeTab.value)
  return Object.entries(appliedFilters.value).some(([key, value]) => value !== defaults[key as keyof OrderFilters])
})
const tabItems = computed(() => CUSTOMER_ORDER_TABS.map(tab => ({
  ...tab,
  count: queryCustomerOrders({
    tab: tab.key,
    filters: tab.key === activeTab.value ? appliedFilters.value : filtersForTab(tab.key)
  }).total
})))
const activeTabLabel = computed(() => CUSTOMER_ORDER_TABS.find(tab => tab.key === activeTab.value)?.label || '客户订单')

const moneyColumnKeys = new Set(['orderAmount', 'verificationAmount'])
const columns = computed(() => [
  { key: 'actions', label: '操作', width: '220px' },
  ...customerOrderFieldsForTab(activeTab.value).map(field => ({
    ...field,
    align: moneyColumnKeys.has(field.key) ? 'right' as const : undefined
  }))
])

const moneyFormatter = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const statusTone = (status: string) => {
  if (['已完成', '生效中', '核销成功', '已签收', '已发货'].includes(status)) return 'success'
  if (['订单异常', '下单失败', '未生成', '签署失败', '核销失败', '异常暂停', '已关闭'].includes(status)) return 'danger'
  if (status.includes('待') || status === '配送中' || status === '签署中' || status === '未处理') return 'warning'
  return 'neutral'
}

function applyFilters() {
  appliedFilters.value = { ...draftFilters }
  currentPage.value = 1
}

function resetFilters() {
  const defaults = filtersForTab(activeTab.value)
  Object.assign(draftFilters, defaults)
  appliedFilters.value = defaults
  currentPage.value = 1
  if (route.query.orderNo !== undefined) router.replace({ query: { ...route.query, orderNo: undefined } })
}

function changeTab(key: string) {
  if (!isTab(key) || key === activeTab.value) return
  activeTab.value = key
  const defaults = filtersForTab(key)
  Object.assign(draftFilters, defaults)
  appliedFilters.value = defaults
  currentPage.value = 1
  router.replace({ query: { ...route.query, tab: key === 'customer' ? undefined : key, orderNo: undefined } })
}

function openDetails(order: CustomerOrder) {
  const detail = { name: 'sales.customerOrderDetail', params: { poNo: order.poNo } }
  const popup = window.open(router.resolve(detail).href, '_blank', 'popup=yes,width=1200,height=900,scrollbars=yes,resizable=yes')
  if (popup) {
    // Same-origin popup creation copies the scoped preview session before dropping opener access.
    popup.opener = null
    return
  }
  router.push(detail)
}

function sendPaymentReminder(order: CustomerOrder) {
  remindedOrders.value = new Set(remindedOrders.value).add(order.no)
  showWorkbenchToast(`已生成本地支付提醒：${order.no}`)
}

function downloadContract(order: CustomerOrder) {
  if (!canDownloadCustomerOrderContract(order.contractStatus)) return
  downloadTextFile({
    content: `合同预览\n合同单编号：${order.contractNo}\n采购单编号（PO）：${order.poNo}\n采购单位：${order.purchasingUnit}\n应付金额：${moneyFormatter.format(order.payableAmount)} 元`,
    fileName: `${order.contractNo}-合同预览.txt`,
    mimeType: 'text/plain;charset=utf-8'
  })
}

function exportOrders() {
  if (result.value.error) {
    showWorkbenchToast(result.value.error)
    return
  }
  const rows = queryCustomerOrders({ tab: activeTab.value, filters: appliedFilters.value, pageSize: CUSTOMER_ORDERS.length }).items
  const fields = customerOrderFieldsForTab(activeTab.value)
  const csvCell = (value: unknown) => `"${String(value ?? '').split('"').join('""')}"`
  const csv = [
    fields.map(field => csvCell(field.label)).join(','),
    ...rows.map(row => fields.map(field => csvCell(row[field.key as keyof CustomerOrder])).join(','))
  ].join('\n')
  downloadTextFile({
    content: `\ufeff${csv}`,
    fileName: `客户订单管理-${activeTabLabel.value}-${new Date().toISOString().slice(0, 10)}.csv`,
    mimeType: 'text/csv;charset=utf-8'
  })
}

function proxyOrder() {
  router.push('/sales/agreement-members')
}

watch([() => route.meta.pageId, () => route.query.tab, () => route.query.orderNo], ([pageId, value, orderNo], previous) => {
  if (pageId !== PAGE_ID) return
  const next = normalizeCustomerOrderTab(value) as CustomerOrderTab
  if (next !== activeTab.value || orderNo !== previous?.[2]) {
    activeTab.value = next
    const defaults = { ...filtersForTab(next), number: linkedOrderNo(orderNo) }
    Object.assign(draftFilters, defaults)
    appliedFilters.value = defaults
    currentPage.value = 1
  }
})

onMounted(() => appStore.ensureStaticTab(PAGE_ID))
</script>

<template>
  <section class="customer-orders-page">
    <ContentPageHeader title="客户订单管理" description="集中查看客户订单、待处理事项与付款状态。">
      <template #actions>
        <button class="btn btn-secondary" type="button" @click="exportOrders">导出订单报表</button>
        <button class="btn btn-primary" type="button" @click="proxyOrder" title="进入协议会员管理演示">代客下单</button>
      </template>
    </ContentPageHeader>

    <div class="customer-orders-workspace">
      <form data-filter-layout class="sales-filter-grid standard-filter-controls standard-filter-surface workbench-list-filter-grid" aria-label="客户订单查询" @submit.prevent="applyFilters">
        <FilterField layout="placeholder" label="编号查询" data-filter-condition>
          <input v-model="draftFilters.number" type="search" placeholder="采购单编号 / PO号" autocomplete="off" />
        </FilterField>
        <FilterField layout="placeholder" label="下单时间" data-filter-condition data-filter-span="2" group class="sales-filter-grid__range">
          <span v-if="draftFilters.orderStart || draftFilters.orderEnd" class="sales-range-caption" aria-hidden="true">下单时间</span>
          <div class="sales-date-range" role="group" aria-label="下单时间">
            <span class="filter-date-control" :class="{ 'is-empty': !draftFilters.orderStart }">
              <input v-model="draftFilters.orderStart" type="date" aria-label="下单开始日期" :aria-invalid="result.error.startsWith('下单')" />
              <span v-if="!draftFilters.orderStart" class="filter-date-placeholder" aria-hidden="true">下单开始日期</span>
            </span>
            <span aria-hidden="true">至</span>
            <span class="filter-date-control" :class="{ 'is-empty': !draftFilters.orderEnd }">
              <input v-model="draftFilters.orderEnd" type="date" aria-label="下单结束日期" :aria-invalid="result.error.startsWith('下单')" />
              <span v-if="!draftFilters.orderEnd" class="filter-date-placeholder" aria-hidden="true">下单结束日期</span>
            </span>
          </div>
        </FilterField>
        <FilterField layout="placeholder" label="核销状态" data-filter-condition>
          <FilterSelect v-model="draftFilters.verificationStatus" label="核销状态">
            <option value="全部">全部</option>
            <option value="未核销">未核销</option>
            <option value="核销失败">核销失败</option>
            <option value="核销成功">核销成功</option>
          </FilterSelect>
        </FilterField>
        <FilterField layout="placeholder" label="客户类型" data-filter-condition>
          <FilterSelect v-model="draftFilters.customerType" label="客户类型">
            <option value="全部">全部</option>
            <option value="渠道">渠道</option>
            <option value="直销">直销</option>
          </FilterSelect>
        </FilterField>
        <FilterField layout="placeholder" label="名称查询" data-filter-condition>
          <input v-model="draftFilters.name" type="search" placeholder="客户名称 / SI 名称 / 销售客户名称" autocomplete="off" />
        </FilterField>
        <FilterField layout="placeholder" label="核销时间" data-filter-condition data-filter-span="2" group class="sales-filter-grid__range">
          <span v-if="draftFilters.verificationStart || draftFilters.verificationEnd" class="sales-range-caption" aria-hidden="true">核销时间</span>
          <div class="sales-date-range" role="group" aria-label="核销时间">
            <span class="filter-date-control" :class="{ 'is-empty': !draftFilters.verificationStart }">
              <input v-model="draftFilters.verificationStart" type="date" aria-label="核销开始日期" :aria-invalid="result.error.startsWith('核销')" />
              <span v-if="!draftFilters.verificationStart" class="filter-date-placeholder" aria-hidden="true">核销开始日期</span>
            </span>
            <span aria-hidden="true">至</span>
            <span class="filter-date-control" :class="{ 'is-empty': !draftFilters.verificationEnd }">
              <input v-model="draftFilters.verificationEnd" type="date" aria-label="核销结束日期" :aria-invalid="result.error.startsWith('核销')" />
              <span v-if="!draftFilters.verificationEnd" class="filter-date-placeholder" aria-hidden="true">核销结束日期</span>
            </span>
          </div>
        </FilterField>
        <FilterField layout="placeholder" label="订单类型" data-filter-condition>
          <FilterSelect v-model="draftFilters.orderType" label="订单类型">
            <option value="全部">全部</option>
            <option value="协议产品">协议产品</option>
            <option value="普通产品">普通产品</option>
          </FilterSelect>
        </FilterField>
        <div data-filter-actions class="sales-filter-actions workbench-list-filter-actions workbench-list-filter-actions--row">
          <button class="btn btn-secondary" type="button" @click="resetFilters">重置</button>
          <button class="btn btn-primary" type="submit">查询</button>
        </div>
        <p v-if="result.error" data-filter-note class="sales-filter-error" role="alert">{{ result.error }}</p>
      </form>

      <ListSurface :state="result.error ? 'error' : result.total ? 'data' : 'empty'">
        <template #tabs><ContentTabs :items="tabItems" :model-value="activeTab" label="客户订单分类" @update:model-value="changeTab" /></template>
        <template #toolbar><strong>{{ activeTabLabel }}</strong><span class="sales-result-count">当前筛选共 {{ result.total }} 条</span></template>
        <FeedbackState v-if="result.error" state="error" title="日期范围无效" :description="result.error" />
        <FeedbackState v-else-if="!result.total" :state="hasAppliedFilters ? 'filtered-empty' : 'empty'" title="没有符合条件的订单" description="请调整查询条件后重试。" />
        <DataTable v-else :columns="columns" :rows="result.items" row-key="poNo" caption="客户订单列表" density="compact">
          <template #cell-actions="{ row }">
            <div class="sales-row-actions">
              <button v-if="canDownloadCustomerOrderContract(row.contractStatus)" type="button" @click="downloadContract(row)">下载合同</button>
              <button v-if="row.orderStatus === '待付款'" type="button" @click="sendPaymentReminder(row)">{{ remindedOrders.has(row.no) ? '已提醒' : '支付提醒' }}</button>
              <button type="button" @click="openDetails(row)">查看详情</button>
            </div>
          </template>
          <template #cell-verificationAt="{ row }">{{ row.verificationAt || '—' }}</template>
          <template #cell-failureStatus="{ row }"><StatusTag :tone="statusTone(row.failureStatus)">{{ row.failureStatus }}</StatusTag></template>
          <template #cell-orderAmount="{ row }">{{ moneyFormatter.format(row.orderAmount) }}</template>
          <template #cell-verificationStatus="{ row }"><StatusTag :tone="statusTone(row.verificationStatus)">{{ row.verificationStatus }}</StatusTag></template>
          <template #cell-orderStatus="{ row }"><StatusTag :tone="statusTone(row.orderStatus)">{{ row.orderStatus }}</StatusTag></template>
          <template #cell-contractStatus="{ row }"><StatusTag :tone="statusTone(row.contractStatus)">{{ row.contractStatus }}</StatusTag></template>
        </DataTable>
        <template #pagination><Pagination v-model:page="currentPage" :page-size="PAGE_SIZE" :total="result.total" /></template>
      </ListSurface>
    </div>

  </section>
</template>

<style scoped>
.customer-orders-page { display: grid; gap: var(--space-4, 16px); min-width: 0; overflow-x: clip; }
.customer-orders-workspace { display: grid; gap: var(--space-3, 12px); min-width: 0; }
.sales-filter-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3, 12px); align-items: start; min-width: 0; }
.sales-filter-grid__range { min-width: 0; }
.sales-range-caption { margin-bottom: var(--space-1, 4px); color: var(--color-text-secondary); }
.sales-date-range { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: var(--space-2, 8px); align-items: center; min-width: 0; }
.filter-date-control { position: relative; display: block; min-width: 0; }
.filter-date-control input { width: 100%; }
.filter-date-placeholder { position: absolute; top: 50%; left: var(--space-3, 12px); transform: translateY(-50%); color: var(--color-text-tertiary); font-size: var(--text-sm, 13px); pointer-events: none; }
.filter-date-control.is-empty:not(:focus-within) input::-webkit-datetime-edit { opacity: 0; }
.filter-date-control:focus-within .filter-date-placeholder { display: none; }
.sales-filter-actions { display: flex; gap: var(--space-2, 8px); align-items: center; }
.sales-filter-actions .btn { min-height: var(--control-height-md, 36px); }
.customer-orders-page :deep(.filter-select-native:disabled) { opacity: 1; color: var(--color-text-primary); background: var(--color-surface-subtle); cursor: not-allowed; }
.sales-filter-error { grid-column: 1 / -1; margin: 0; color: var(--color-danger); font-size: var(--text-xs, 12px); }
.sales-result-count { margin-left: var(--space-2, 8px); color: var(--color-text-tertiary); font-weight: 400; }
.customer-orders-page :deep(.cs-data-table) { min-width: 2240px; }
.customer-orders-page :deep([data-column='actions']) { left: 0; right: auto; min-width: 220px; }
.customer-orders-page :deep(.cs-data-table tbody tr:hover [data-column='actions']) {
  /* Keep the shared hover tint over an opaque surface so scrolled text cannot show through. */
  background: linear-gradient(var(--color-primary-subtle), var(--color-primary-subtle)), var(--color-surface) !important;
}
.sales-row-actions { display: flex; flex-wrap: nowrap; gap: var(--space-2, 8px); align-items: center; }
.sales-row-actions button { flex: none; padding: 0; border: 0; background: transparent; color: var(--color-primary); font: inherit; white-space: nowrap; cursor: pointer; }
.sales-row-actions button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
@container (min-width: 720px) { .sales-filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .sales-filter-grid__range { grid-column: span 2; } }
</style>
