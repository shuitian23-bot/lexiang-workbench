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
import { useDialogFocusManager } from '@/composables/useDialogFocusManager'
import { CUSTOMER_ORDERS, CUSTOMER_ORDER_TABS, canDownloadCustomerOrderContract, createCustomerOrderFilters, customerOrderFieldsForTab, normalizeCustomerOrderTab, queryCustomerOrders } from '@/services/customerOrders'
import { showWorkbenchToast } from '@/services/toast'
import { useAppStore } from '@/stores/app'
import { downloadTextFile } from '@/utils/download'

type CustomerOrder = (typeof CUSTOMER_ORDERS)[number]
type CustomerOrderField = keyof CustomerOrder
type CustomerOrderTab = (typeof CUSTOMER_ORDER_TABS)[number]['key']
const PAGE_ID = 'sales.customerOrders'
const PAGE_SIZE = 6
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const pageRoot = ref<HTMLElement | null>(null)
const selectedOrder = ref<CustomerOrder | null>(null)
const remindedOrders = ref(new Set<string>())
const currentPage = ref(1)

const isTab = (value: unknown): value is CustomerOrderTab => CUSTOMER_ORDER_TABS.some(tab => tab.key === value)
const activeTab = ref<CustomerOrderTab>(normalizeCustomerOrderTab(route.query.tab) as CustomerOrderTab)

const draftFilters = reactive(createCustomerOrderFilters())
const appliedFilters = ref(createCustomerOrderFilters())
const result = computed(() => queryCustomerOrders({
  tab: activeTab.value,
  filters: appliedFilters.value,
  page: currentPage.value,
  pageSize: PAGE_SIZE
}))
const hasAppliedFilters = computed(() => Object.entries(appliedFilters.value).some(([, value]) => value && value !== '全部'))
const tabItems = computed(() => CUSTOMER_ORDER_TABS.map(tab => ({
  ...tab,
  count: queryCustomerOrders({ tab: tab.key, filters: appliedFilters.value }).total
})))
const activeTabLabel = computed(() => CUSTOMER_ORDER_TABS.find(tab => tab.key === activeTab.value)?.label || '客户订单')

const orderFields = computed(() => customerOrderFieldsForTab(activeTab.value))
const moneyColumnKeys = new Set(['orderAmount', 'verificationAmount'])
const columns = computed(() => [
  { key: 'actions', label: '操作', width: '220px' },
  ...orderFields.value.map(field => ({
    ...field,
    align: moneyColumnKeys.has(field.key) ? 'right' as const : undefined
  }))
])

const moneyFormatter = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const statusTone = (status: string) => {
  if (['已完成', '生效中', '核销成功', '已签收', '已发货'].includes(status)) return 'success'
  if (['订单异常', '下单失败', '签署失败', '核销失败', '异常暂停'].includes(status)) return 'danger'
  if (status.includes('待') || status === '签署中' || status === '未处理') return 'warning'
  return 'neutral'
}

const detailGroups = computed(() => {
  const order = selectedOrder.value
  if (!order) return []
  const groups = [
    { title: '订单信息', fields: [
      ['采购单编号（PO）', order.poNo], ['生产单（SO）', order.soNo], ['下单时间', order.orderedAt],
      ['订单类型', order.orderType], ['客户类型', order.customerType], ['有效期', order.validity]
    ] },
    { title: '收货信息', fields: [
      ['采购单位', order.purchasingUnit], ['采购联系人', order.buyerName], ['收货单位', order.deliverToName],
      ['销售单位', order.soldToName], ['SI 名称', order.si]
    ] },
    { title: '发票信息', fields: [
      ['发票类型', '电子普通发票'], ['发票抬头', order.customer], ['纳税人识别号', '—'], ['开票内容', '商品明细']
    ] },
    { title: '合同与核销', fields: [
      ['合同单编号', order.contractNo], ['合同类型', order.contractType], ['合同状态', order.contractStatus],
      ['签署时间', order.signedAt], ['核销状态', order.verificationStatus], ['核销时间', order.verificationAt || '—'],
      ['待核销金额/可核销金额', order.verificationAmount]
    ] },
    { title: '付款与物流', fields: [
      ['付款方式', order.paymentMethod], ['应付金额', moneyFormatter.format(order.payableAmount)],
      ['已付金额', moneyFormatter.format(order.paidAmount)], ['付款时间', order.paymentAt],
      ['物流状态', order.logisticsStatus], ['发货时间', order.shippedAt]
    ] }
  ]
  if (order.orderStatus === '下单失败') {
    groups.push({ title: '失败订单处理', fields: [
      ['处理状态', order.failureStatus], ['处理意见', order.failureOpinion], ['失败原因', order.failureReason]
    ] })
  }
  return groups
})

const orderProgress = computed(() => {
  const order = selectedOrder.value
  if (!order) return []
  return [
    { label: '提交订单', reached: true, time: order.orderedAt },
    { label: '付款成功', reached: order.paidAmount >= order.payableAmount, time: order.paymentAt },
    { label: '发货', reached: order.shippedAt !== '—', time: order.shippedAt },
    { label: '交易完成', reached: order.orderStatus === '已完成', time: '' }
  ]
})

function applyFilters() {
  appliedFilters.value = { ...draftFilters }
  currentPage.value = 1
}

function resetFilters() {
  Object.assign(draftFilters, createCustomerOrderFilters())
  appliedFilters.value = createCustomerOrderFilters()
  currentPage.value = 1
}

function changeTab(key: string) {
  if (!isTab(key)) return
  activeTab.value = key
  currentPage.value = 1
  router.replace({ query: { ...route.query, tab: key === 'customer' ? undefined : key } })
}

function openDetails(order: CustomerOrder) {
  selectedOrder.value = order
}

function closeDetails() {
  selectedOrder.value = null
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

function proxyOrder() {
  router.push('/sales/agreement-members')
}

function exportOrders() {
  if (result.value.error) {
    showWorkbenchToast(result.value.error)
    return
  }
  const rows = queryCustomerOrders({ tab: activeTab.value, filters: appliedFilters.value, pageSize: CUSTOMER_ORDERS.length }).items
  const csvCell = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"'
  const csv = [
    orderFields.value.map(field => csvCell(field.label)).join(','),
    ...rows.map(row => orderFields.value.map(field => csvCell(row[field.key as CustomerOrderField])).join(','))
  ].join('\n')
  downloadTextFile({
    content: `\ufeff${csv}`,
    fileName: `客户订单管理-${activeTabLabel.value}-${new Date().toISOString().slice(0, 10)}.csv`,
    mimeType: 'text/csv;charset=utf-8'
  })
}

watch([() => route.meta.pageId, () => route.query.tab], ([pageId, value]) => {
  if (pageId !== PAGE_ID) {
    closeDetails()
    return
  }
  const next = normalizeCustomerOrderTab(value) as CustomerOrderTab
  if (next !== activeTab.value) {
    activeTab.value = next
    currentPage.value = 1
  }
})

onMounted(() => appStore.ensureStaticTab(PAGE_ID))
useDialogFocusManager(pageRoot, '.customer-order-dialog', '.customer-order-dialog__panel')
</script>

<template>
  <section ref="pageRoot" class="customer-orders-page">
    <ContentPageHeader title="客户订单管理" description="集中查看客户订单、待处理事项与付款状态。">
      <template #actions>
        <button class="btn btn-secondary" type="button" @click="exportOrders">导出订单报表</button>
        <button class="btn btn-primary" type="button" @click="proxyOrder">代客下单</button>
      </template>
    </ContentPageHeader>

    <div class="sales-demo-notice" role="note">当前为离线演示数据。下载合同、支付提醒和查看详情仅用于交互预览。</div>

    <div class="customer-orders-workspace">
      <form data-filter-layout data-filter-inline-actions class="sales-filter-grid standard-filter-controls standard-filter-surface" aria-label="客户订单查询" @submit.prevent="applyFilters">
        <FilterField layout="placeholder" label="编号查询" data-filter-condition>
          <input v-model="draftFilters.number" type="search" placeholder="采购单编号 / PO号" autocomplete="off" />
        </FilterField>
        <FilterField layout="placeholder" label="名称查询" data-filter-condition>
          <input v-model="draftFilters.name" type="search" placeholder="客户名称 / SI名称" autocomplete="off" />
        </FilterField>
        <FilterField layout="placeholder" label="核销状态" data-filter-condition>
          <FilterSelect v-model="draftFilters.verificationStatus" label="核销状态">
            <option value="全部">全部</option>
            <option value="未核销">未核销</option>
            <option value="核销成功">核销成功</option>
            <option value="核销失败">核销失败</option>
          </FilterSelect>
        </FilterField>
        <FilterField layout="placeholder" label="客户类型" data-filter-condition>
          <FilterSelect v-model="draftFilters.customerType" label="客户类型">
            <option value="全部">全部</option>
            <option value="渠道">渠道</option>
            <option value="直销">直销</option>
          </FilterSelect>
        </FilterField>
        <FilterField layout="placeholder" label="订单类型" data-filter-condition>
          <FilterSelect v-model="draftFilters.orderType" label="订单类型">
            <option value="全部">全部</option>
            <option value="协议产品">协议产品</option>
            <option value="普通产品">普通产品</option>
          </FilterSelect>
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
        <div data-filter-actions class="sales-filter-actions">
          <button class="btn btn-secondary" type="button" @click="resetFilters">重置</button>
          <button class="btn btn-primary" type="submit">查询</button>
        </div>
        <p data-filter-note v-if="result.error" class="sales-filter-error" role="alert">{{ result.error }}</p>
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
          <template #cell-customer="{ row }"><strong>{{ row.customer }}</strong><small>{{ row.si }}</small></template>
          <template #cell-orderAmount="{ row }">{{ moneyFormatter.format(row.orderAmount) }}</template>
          <template #cell-verificationAt="{ row }">{{ row.verificationAt || '—' }}</template>
          <template #cell-failureStatus="{ row }"><StatusTag :tone="statusTone(row.failureStatus)">{{ row.failureStatus }}</StatusTag></template>
          <template #cell-verificationStatus="{ row }"><StatusTag :tone="statusTone(row.verificationStatus)">{{ row.verificationStatus }}</StatusTag></template>
          <template #cell-orderStatus="{ row }"><StatusTag :tone="statusTone(row.orderStatus)">{{ row.orderStatus }}</StatusTag></template>
          <template #cell-contractStatus="{ row }"><StatusTag :tone="statusTone(row.contractStatus)">{{ row.contractStatus }}</StatusTag></template>
        </DataTable>
        <template #pagination><Pagination v-model:page="currentPage" :page-size="PAGE_SIZE" :total="result.total" /></template>
      </ListSurface>
    </div>

    <div v-if="selectedOrder" class="customer-order-dialog" @click.self="closeDetails">
      <section class="customer-order-dialog__panel" aria-labelledby="customer-order-dialog-title">
        <header class="customer-order-dialog__header">
          <h2 id="customer-order-dialog-title">订单详情</h2>
          <button class="btn btn-secondary" type="button" data-dialog-close @click="closeDetails">关闭</button>
        </header>
        <div class="customer-order-dialog__body" role="region" aria-label="订单详情内容" tabindex="0">
          <div class="customer-order-detail__summary">
            <strong>{{ selectedOrder.poNo }}</strong>
            <StatusTag :tone="statusTone(selectedOrder.orderStatus)">{{ selectedOrder.orderStatus }}</StatusTag>
            <span>应付金额 {{ moneyFormatter.format(selectedOrder.payableAmount) }} 元</span>
          </div>
          <ol class="customer-order-detail__progress" aria-label="订单进度">
            <li v-for="step in orderProgress" :key="step.label" :class="{ 'is-reached': step.reached }">
              <span>{{ step.label }}</span>
              <span class="customer-order-detail__step-time">{{ step.reached ? (step.time || '已完成') : '未到达' }}</span>
            </li>
          </ol>
          <div class="customer-order-detail__groups">
            <section v-for="group in detailGroups" :key="group.title" class="customer-order-detail__group">
              <h3>{{ group.title }}</h3>
              <dl>
                <template v-for="[label, value] in group.fields" :key="label">
                  <dt>{{ label }}</dt><dd>{{ value }}</dd>
                </template>
              </dl>
            </section>
          </div>
          <section class="customer-order-detail__group">
            <h3>订单备注</h3>
            <p>{{ selectedOrder.remark || '暂无用户备注' }}</p>
          </section>
          <section class="customer-order-detail__group">
            <h3>商品信息</h3>
            <div class="customer-order-detail__table">
              <table aria-label="订单商品">
                <thead><tr><th scope="col">商品名称</th><th scope="col">物料编码</th><th scope="col">单价（元）</th><th scope="col">数量</th><th scope="col">总价（元）</th></tr></thead>
                <tbody>
                  <tr>
                    <td>{{ selectedOrder.productName }}</td><td>{{ selectedOrder.productCode }}</td>
                    <td>{{ moneyFormatter.format(selectedOrder.unitPrice) }}</td><td>{{ selectedOrder.quantity }}</td>
                    <td>{{ moneyFormatter.format(selectedOrder.unitPrice * selectedOrder.quantity) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.customer-orders-page { display: grid; gap: var(--space-4, 16px); min-width: 0; overflow-x: clip; }
.customer-orders-workspace { display: grid; gap: var(--space-3, 12px); min-width: 0; }
.sales-demo-notice { padding: var(--space-3, 12px) var(--space-4, 16px); border: 1px solid var(--color-primary-border); border-radius: var(--radius-md); background: var(--color-primary-subtle); color: var(--color-text-secondary); }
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
.sales-filter-error { grid-column: 1 / -1; margin: 0; color: var(--color-danger); font-size: var(--text-xs, 12px); }
.sales-result-count { margin-left: var(--space-2, 8px); color: var(--color-text-tertiary); font-weight: 400; }
.sales-row-actions { display: flex; flex-wrap: wrap; gap: var(--space-2, 8px); }
.sales-row-actions button { flex-shrink: 0; padding: 0; border: 0; background: transparent; color: var(--color-primary); font: inherit; white-space: nowrap; cursor: pointer; }
.sales-row-actions button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.customer-orders-page :deep(.cs-data-table) { min-width: 2240px; }
.customer-orders-page :deep([data-column='actions']) { left: 0; right: auto; min-width: 220px; }
.customer-orders-page :deep(.cs-data-table tbody tr:hover [data-column='actions']) {
  /* Keep the shared hover tint over an opaque surface so scrolled text cannot show through. */
  background: linear-gradient(var(--color-primary-subtle), var(--color-primary-subtle)), var(--color-surface) !important;
}
.customer-orders-page :deep([data-column='customer']) strong,
.customer-orders-page :deep([data-column='customer']) small { display: block; }
.customer-orders-page :deep([data-column='customer']) small { margin-top: var(--space-1, 4px); color: var(--color-text-tertiary); }
.customer-order-dialog { position: fixed; inset: 0; z-index: 1200; display: grid; place-items: center; padding: var(--space-6, 24px); background: var(--color-overlay); }
.customer-order-dialog__panel { display: grid; grid-template-rows: auto minmax(0, 1fr); width: min(960px, 100%); max-height: calc(100dvh - 2 * var(--space-6, 24px)); min-height: 0; border-radius: var(--radius-lg); background: var(--color-surface); box-shadow: var(--shadow-lg); }
.customer-order-dialog__header { display: flex; justify-content: space-between; align-items: center; gap: var(--space-3, 12px); padding: var(--space-4, 16px) var(--space-6, 24px); border-bottom: 1px solid var(--color-border-subtle); }
.customer-order-dialog__header h2 { margin: 0; font-size: var(--text-lg, 18px); }
.customer-order-dialog__body { display: grid; gap: var(--space-4, 16px); min-width: 0; overflow: auto; overscroll-behavior: contain; padding: var(--space-6, 24px); }
.customer-order-detail__summary { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3, 12px); }
.customer-order-detail__progress { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: var(--space-2, 8px); margin: 0; padding: 0; list-style: none; }
.customer-order-detail__progress li { display: grid; gap: var(--space-1, 4px); padding: var(--space-2, 8px) var(--space-3, 12px); border-radius: var(--radius-md); background: var(--color-bg-subtle); color: var(--color-text-secondary); }
.customer-order-detail__progress li.is-reached { background: var(--color-primary-subtle); color: var(--color-primary); }
.customer-order-detail__step-time { font-size: var(--text-xs, 12px); }
.customer-order-detail__groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: var(--space-3, 12px); }
.customer-order-detail__group { min-width: 0; padding: var(--space-3, 12px); border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); }
.customer-order-detail__group h3 { margin: 0 0 var(--space-3, 12px); font-size: var(--text-base, 14px); }
.customer-order-detail__group p { margin: 0; }
.customer-order-detail__group dl { display: grid; grid-template-columns: minmax(0, 115px) minmax(0, 1fr); gap: var(--space-2, 8px); margin: 0; }
.customer-order-detail__group dt { color: var(--color-text-secondary); }
.customer-order-detail__group dd { margin: 0; overflow-wrap: anywhere; }
.customer-order-detail__table { overflow: auto; }
.customer-order-detail__table table { width: 100%; min-width: 510px; border-collapse: collapse; text-align: left; }
.customer-order-detail__table th, .customer-order-detail__table td { padding: var(--space-2, 8px); }
.customer-order-detail__table th { background: var(--color-bg-subtle); color: var(--color-text-secondary); font-weight: 500; }
.customer-order-detail__table td { border-bottom: 1px solid var(--color-border-subtle); }
@container (min-width: 720px) { .sales-filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .sales-filter-grid__range { grid-column: span 2; } }
@container (min-width: 1040px) { .sales-filter-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
</style>
