import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import { computed, reactive, ref } from 'vue'

const serviceUrl = new URL('../src/services/customerOrders.js', import.meta.url)
const viewUrl = new URL('../src/views/order/CustomerOrdersView.vue', import.meta.url)
const detailUrl = new URL('../src/views/order/CustomerOrderDetailView.vue', import.meta.url)
const routerUrl = new URL('../src/router/index.ts', import.meta.url)

async function mountOrders(query = {}) {
  const source = await readFile(viewUrl, 'utf8')
  const setup = stripTypeScriptTypes(source.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1].replace(/^import .*\n/gm, ''))
  const service = await import(serviceUrl)
  const downloads = [], messages = [], watchers = [], opened = [], navigations = []
  const popup = { opener: {} }
  let blockPopup = false
  const route = { meta: { pageId: 'sales.customerOrders' }, query }
  const context = vm.createContext({
    ...service, computed, reactive, ref,
    useRoute: () => route, useRouter: () => ({
      replace() {},
      push(location) { navigations.push(location) },
      resolve: ({ name, params }) => {
        assert.equal(name, 'sales.customerOrderDetail')
        return { href: `/admin-vue/poc/workbench/sales/customer-orders/${params.poNo}/detail` }
      }
    }),
    window: {
      open(url, target, features) {
        opened.push({ url, target, features })
        return blockPopup ? null : popup
      }
    },
    useAppStore: () => ({ ensureStaticTab() {} }), onMounted() {},
    watch: (sources, callback) => watchers.push(callback),
    downloadTextFile: file => downloads.push(file), showWorkbenchToast: message => messages.push(message)
  })
  vm.runInContext(setup, context, { filename: 'CustomerOrdersView.vue setup' })
  const state = vm.runInContext('({ draftFilters, appliedFilters, result, activeTab, currentPage, openDetails, applyFilters, resetFilters, exportOrders, downloadContract })', context)
  return { ...state, route, downloads, messages, opened, navigations, popup, blockPopups() { blockPopup = true }, changeQuery(value, pageId = 'sales.customerOrders') {
    route.query.tab = value; route.meta.pageId = pageId
    for (const callback of watchers) callback([pageId, value])
  } }
}

test('customer order tabs retain their defaults and can query pending or ordinary products', async () => {
  const { CUSTOMER_ORDER_TABS, normalizeCustomerOrderTab, queryCustomerOrders } = await import(serviceUrl)

  assert.deepEqual(CUSTOMER_ORDER_TABS.map(tab => tab.key), [
    'customer', 'latest', 'pending', 'unpaid', 'abnormal', 'failed'
  ])
  assert.equal(queryCustomerOrders({ tab: 'customer' }).total, 5)
  assert.ok(queryCustomerOrders({ tab: 'pending' }).items.some(row => row.orderType === '普通产品'))
  assert.ok(queryCustomerOrders({ tab: 'pending' }).items.every(row => row.pending))
  assert.deepEqual(queryCustomerOrders({ filters: { orderType: '普通产品' } }).items.map(row => row.poNo), ['B2026102405103001X'])
  assert.equal(queryCustomerOrders({ filters: { orderType: '全部' } }).total, 6)
  assert.deepEqual(queryCustomerOrders({ tab: 'unpaid' }).items.map(row => row.no), [
    'B2026102606485001X'
  ])
  assert.deepEqual(queryCustomerOrders({ tab: 'abnormal' }).items.map(row => row.orderStatus), ['订单异常'])
  assert.deepEqual(queryCustomerOrders({ tab: 'failed' }).items.map(row => row.orderStatus), ['下单失败'])
  assert.equal(normalizeCustomerOrderTab('pending'), 'pending')
  assert.equal(normalizeCustomerOrderTab(['unpaid']), 'unpaid')
  assert.equal(normalizeCustomerOrderTab(undefined), 'customer')
  assert.equal(normalizeCustomerOrderTab(null), 'customer')
  assert.equal(normalizeCustomerOrderTab('not-a-tab'), 'customer')
})

test('customer order query combines business values without display prefixes', async () => {
  const { queryCustomerOrders } = await import(serviceUrl)

  const result = queryCustomerOrders({
    filters: {
      number: '6485',
      name: '昊刻',
      verificationStatus: '未核销',
      orderType: '协议产品',
      orderStart: '2026-10-26',
      orderEnd: '2026-10-26'
    }
  })

  assert.equal(result.error, '')
  assert.equal(result.total, 1)
  assert.equal(result.items[0].no, 'B2026102606485001X')
})

test('customer order query rejects reversed dates and paginates valid results', async () => {
  const { queryCustomerOrders } = await import(serviceUrl)

  assert.deepEqual(queryCustomerOrders({
    filters: { orderStart: '2026-10-27', orderEnd: '2026-10-26' }
  }), {
    items: [],
    total: 0,
    page: 1,
    pageSize: 6,
    error: '下单开始日期不能晚于结束日期。'
  })

  const page = queryCustomerOrders({ page: 2, pageSize: 2 })
  assert.equal(page.total, 5)
  assert.equal(page.page, 2)
  assert.deepEqual(page.items.map(row => row.no), ['B2026102506184001X', 'B2026102304932001X'])
})

test('customer order verification dates compose with customer type and require a recorded verification', async () => {
  const { queryCustomerOrders } = await import(serviceUrl)
  const filters = { customerType: '直销', verificationStart: '2026-10-25', verificationEnd: '2026-10-25' }
  assert.deepEqual(queryCustomerOrders({ filters }).items.map(row => row.no), ['B2026102506184001X'])
  assert.equal(queryCustomerOrders({ filters: { ...filters, customerType: '渠道' } }).total, 0)
  assert.equal(queryCustomerOrders({ filters: { verificationEnd: '2026-10-25' } }).total, 1)
  assert.equal(queryCustomerOrders({ filters: { ...filters, verificationStart: '2026-10-26' } }).error, '核销开始日期不能晚于结束日期。')
})

test('only downloadable contracts produce a local preview and details use the selected order', async () => {
  const { CUSTOMER_ORDERS, canDownloadCustomerOrderContract, findCustomerOrder } = await import(serviceUrl)
  const page = await mountOrders()
  assert.deepEqual(CUSTOMER_ORDERS.filter(order => canDownloadCustomerOrderContract(order.contractStatus)).map(order => order.no), [
    'B2026102606488001X', 'B2026102506184001X', 'B2026102304932001X'
  ])
  page.downloadContract(CUSTOMER_ORDERS[1])
  assert.equal(page.downloads.length, 0)
  page.downloadContract(CUSTOMER_ORDERS[2])
  assert.equal(page.downloads[0].fileName, 'HT2026102506184-合同预览.txt')
  page.openDetails(CUSTOMER_ORDERS[5])
  assert.match(page.opened[0].url, /B2026102203821001X\/detail$/)
  assert.equal(page.opened[0].target, '_blank')
  assert.equal(page.popup.opener, null)
  assert.equal(findCustomerOrder('B2026102203821001X').failureReason, '订单创建失败：产品库存校验未通过')
  assert.equal(findCustomerOrder('B2026102405103001X').orderType, '普通产品')
  assert.equal(findCustomerOrder('missing'), undefined)
  page.blockPopups()
  page.openDetails(CUSTOMER_ORDERS[2])
  assert.equal(page.navigations.at(-1).name, 'sales.customerOrderDetail')
  assert.equal(page.navigations.at(-1).params.poNo, CUSTOMER_ORDERS[2].poNo)
})

test('the failed-order CSV includes handling columns and only its matching rows', async () => {
  const page = await mountOrders({ tab: 'failed' })
  page.exportOrders()
  const [head, row] = page.downloads[0].content.split('\n')
  assert.match(head, /失败订单处理状态.*失败订单处理意见.*订单失败原因/)
  assert.match(row, /B2026102203821001X.*产品库存校验未通过/)
  assert.doesNotMatch(page.downloads[0].content, /B2026102606485001X/)
})

test('customer order page uses 1124 filters and accessible local interactions', async () => {
  const view = await readFile(viewUrl, 'utf8')

  assert.equal((view.match(/<ContentPageHeader\b/g) || []).length, 1)
  assert.match(view, /<FilterField\s+layout="placeholder"\s+label="编号查询"/)
  assert.match(view, /<FilterSelect[^>]+label="核销状态">\s*<option value="全部">全部<\/option>/)
  assert.match(view, /<FilterSelect[^>]+label="订单类型">[\s\S]*?<option value="协议产品">协议产品<\/option>/)
  assert.match(view, /class="filter-date-placeholder"[^>]*>下单开始日期<\/span>/)
  assert.match(view, /class="filter-date-placeholder"[^>]*>下单结束日期<\/span>/)
  assert.match(view, /currentPage\.value = 1/)
  assert.match(view, /router\.replace\(\{ query:/)
  assert.match(view, /watch\(\[\(\) => route\.meta\.pageId, \(\) => route\.query\.tab, \(\) => route\.query\.orderNo\]/)
  assert.match(view, /if \(pageId !== PAGE_ID\) return/)
  assert.match(view, /normalizeCustomerOrderTab\(value\)/)
  assert.match(view, /downloadTextFile/)
  assert.match(view, /已生成本地支付提醒/)
  assert.match(view, /<FilterSelect[^>]+label="客户类型"/)
  const detail = await readFile(detailUrl, 'utf8')
  const router = await readFile(routerUrl, 'utf8')
  assert.match(detail, /contractStatus === '签署中' \? '等待签署合同'/)
  assert.match(detail, /money\.format\(order\.unitPrice\)/)
  assert.doesNotMatch(detail, /:global/)
  const start = router.indexOf("path: '/sales/customer-orders/:poNo/detail'")
  assert.notEqual(start, -1)
  const detailRoute = router.slice(start, router.indexOf('},', start))
  assert.match(detailRoute, /component: CustomerOrderDetail/)
  assert.doesNotMatch(detailRoute, /public: true/)
  assert.match(view, /<FeedbackState/)
})

test('customer order export uses actual applied filters and resets after validation errors', async () => {
  const page = await mountOrders()
  page.draftFilters.orderStart = '2026-10-27'
  page.draftFilters.orderEnd = '2026-10-26'
  page.applyFilters()
  assert.equal(page.result.value.error, '下单开始日期不能晚于结束日期。')
  page.exportOrders()
  assert.equal(page.downloads.length, 0, 'An invalid date range must not produce a misleading empty export')
  assert.equal(page.messages.at(-1), page.result.value.error)
  page.resetFilters()
  page.draftFilters.name = '昊刻'
  page.applyFilters()
  page.exportOrders()
  assert.equal(page.downloads.length, 1)
  assert.equal(page.downloads[0].content.split('\n').length, 3)
  assert.match(page.downloads[0].content, /B2026102606485001X/)
  assert.doesNotMatch(page.downloads[0].content, /华北银行/)
})

test('customer order cached page normalizes actual query changes and ignores other pages', async () => {
  const page = await mountOrders({ tab: ['unpaid', 'failed'] })
  assert.equal(page.activeTab.value, 'unpaid')
  page.currentPage.value = 3
  page.changeQuery(null)
  assert.equal(page.activeTab.value, 'customer')
  assert.equal(page.currentPage.value, 1)
  page.changeQuery('pending')
  assert.equal(page.activeTab.value, 'pending')
  page.changeQuery('failed', 'sales.agreementProducts')
  assert.equal(page.activeTab.value, 'pending')
  page.changeQuery('not-a-tab')
  assert.equal(page.activeTab.value, 'customer')
})

test('switching categories loads each date default and reset restores it', async () => {
  const page = await mountOrders({ tab: 'latest' })
  assert.equal(page.draftFilters.orderStart, '2026-08-07')
  page.draftFilters.orderStart = '2026-10-26'
  page.applyFilters()
  page.resetFilters()
  assert.equal(page.appliedFilters.value.orderStart, '2026-08-07')
  page.changeQuery('unpaid')
  assert.equal(page.appliedFilters.value.orderStart, '')
  page.changeQuery('failed')
  assert.equal(page.appliedFilters.value.orderStart, '2026-08-07')
  page.changeQuery('pending')
  assert.equal(page.appliedFilters.value.orderType, '全部')
  assert.equal(page.appliedFilters.value.orderStart, '')
})

test('sales dashboard links start customer orders with the matching order and category applied', async () => {
  const { CUSTOMER_ORDERS } = await import(serviceUrl)
  const abnormal = CUSTOMER_ORDERS.find(order => order.orderStatus === '订单异常')
  const page = await mountOrders({ tab: 'abnormal', orderNo: abnormal.poNo })
  assert.equal(page.activeTab.value, 'abnormal')
  assert.equal(page.appliedFilters.value.number, abnormal.poNo)
  assert.deepEqual(page.result.value.items.map(order => order.poNo), [abnormal.poNo])
  page.resetFilters()
  assert.equal(page.appliedFilters.value.number, '')
})
