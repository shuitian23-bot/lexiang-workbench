export const CUSTOMER_ORDER_TABS = [
  { key: 'customer', label: '客户订单' },
  { key: 'latest', label: '最新订单' },
  { key: 'pending', label: '待处理订单' },
  { key: 'unpaid', label: '待付款' },
  { key: 'abnormal', label: '异常订单' },
  { key: 'failed', label: '失败订单' }
]

export function normalizeCustomerOrderTab(value) {
  const candidate = Array.isArray(value) ? value[0] : value
  return CUSTOMER_ORDER_TABS.some(tab => tab.key === candidate) ? candidate : 'customer'
}

export const CUSTOMER_ORDER_EXPANDED_FIELDS = [
  { key: 'poNo', label: '采购单编号（PO）', width: '190px' },
  { key: 'orderedAt', label: '下单时间', width: '170px' },
  { key: 'validity', label: '有效期', width: '210px' },
  { key: 'customer', label: '客户名称', width: '220px' },
  { key: 'customerType', label: '客户类型', width: '100px' },
  { key: 'orderType', label: '订单类型', width: '110px' },
  { key: 'orderAmount', label: '订单金额', width: '130px' },
  { key: 'verificationStatus', label: '核销状态', width: '110px' },
  { key: 'orderStatus', label: '订单状态', width: '110px' },
  { key: 'contractStatus', label: '合同状态', width: '110px' },
  { key: 'soNo', label: '生产单（SO）', width: '180px' },
  { key: 'verificationAt', label: '核销时间', width: '170px' },
  { key: 'verificationAmount', label: '待核销金额/可核销金额', width: '210px' }
]

export const CUSTOMER_ORDER_FAILED_FIELDS = [
  { key: 'poNo', label: '采购单编号（PO）', width: '190px' },
  { key: 'failureStatus', label: '失败订单处理状态', width: '150px' },
  { key: 'failureOpinion', label: '失败订单处理意见', width: '180px' },
  { key: 'failureReason', label: '订单失败原因', width: '250px' },
  ...CUSTOMER_ORDER_EXPANDED_FIELDS.slice(1, 10)
]

export function customerOrderFieldsForTab(tab = 'customer') {
  if (tab === 'failed') return CUSTOMER_ORDER_FAILED_FIELDS
  return CUSTOMER_ORDER_EXPANDED_FIELDS
}

const DOWNLOADABLE_CONTRACT_STATUSES = new Set(['生效中', '已废弃', '已到期'])

export function canDownloadCustomerOrderContract(status) {
  return DOWNLOADABLE_CONTRACT_STATUSES.has(status)
}

/**
 * @template {{ poNo: string, orderedAt: string, purchasingUnit: string, dealerType: string, payableAmount: number }} Order
 * @param {Order} input
 */
function createCustomerOrder(input) {
  return {
    ...input,
    no: input.poNo,
    time: input.orderedAt,
    customer: input.purchasingUnit,
    customerType: input.dealerType,
    amount: input.payableAmount,
    orderAmount: input.payableAmount
  }
}

export const CUSTOMER_ORDERS = [
  createCustomerOrder({
    contractNo: 'HT2026102606488',
    contractType: '协议采购',
    productCode: 'CTO-M90QG5-032',
    productName: 'ThinkCentre M90q Gen 5',
    unitPrice: 68770.19,
    quantity: 1,
    paymentMethod: '线下转账',
    payableAmount: 68770.19,
    paidAmount: 0,
    paymentAt: '—',
    logisticsStatus: '已关闭',
    buyerName: '陈嘉伟',
    deliverToName: '常州市昊刻数控科技有限公司',
    soldToName: '联想（北京）有限公司',
    poNo: 'B2026102606488001X',
    soNo: 'SO2026102606488',
    dealerType: '直销',
    purchasingUnit: '常州市昊刻数控科技有限公司',
    orderedAt: '2026-10-26 14:31:14',
    validity: '2026-10-26 至 2027-10-25',
    signedAt: '—',
    verificationAt: '',
    verificationAmount: '68,770.19 / 68,770.19',
    shippedAt: '—',
    remark: '客户取消采购',
    si: '昊刻项目SI',
    orderType: '协议产品',
    verificationStatus: '未核销',
    orderStatus: '交易关闭',
    contractStatus: '已废弃',
    failureStatus: '—',
    failureOpinion: '—',
    failureReason: '—',
    pending: false
  }),
  createCustomerOrder({
    contractNo: 'HT2026102606485',
    contractType: '协议采购',
    productCode: 'MTM-M650-512',
    productName: '启天M650 商用台式机',
    unitPrice: 38515,
    quantity: 40,
    paymentMethod: '银行转账',
    payableAmount: 1540600,
    paidAmount: 0,
    paymentAt: '—',
    logisticsStatus: '待发货',
    buyerName: '陈嘉伟',
    deliverToName: '常州市昊刻数控科技有限公司',
    soldToName: '联想（北京）有限公司',
    poNo: 'B2026102606485001X',
    soNo: 'SO2026102606485',
    dealerType: '直销',
    purchasingUnit: '常州市昊刻数控科技有限公司',
    orderedAt: '2026-10-26 11:01:08',
    validity: '2026-10-26 至 2027-10-25',
    signedAt: '—',
    verificationAt: '',
    verificationAmount: '1,540,600.00 / 1,540,600.00',
    shippedAt: '—',
    remark: '等待客户付款',
    si: '昊刻项目SI',
    orderType: '协议产品',
    verificationStatus: '未核销',
    orderStatus: '待付款',
    contractStatus: '签署中',
    failureStatus: '—',
    failureOpinion: '—',
    failureReason: '—',
    pending: true
  }),
  createCustomerOrder({
    contractNo: 'HT2026102506184',
    contractType: '框架协议',
    productCode: 'CTO-M730Q-001',
    productName: 'ThinkCentre M730q-D116',
    unitPrice: 154545.67,
    quantity: 1,
    paymentMethod: '银企直连',
    payableAmount: 154545.67,
    paidAmount: 154545.67,
    paymentAt: '2026-10-25 17:08:26',
    logisticsStatus: '已签收',
    buyerName: '刘海峰',
    deliverToName: '华北银行股份有限公司',
    soldToName: '联想（北京）有限公司',
    poNo: 'B2026102506184001X',
    soNo: 'SO2026102506184',
    dealerType: '直销',
    purchasingUnit: '华北银行股份有限公司',
    orderedAt: '2026-10-25 16:18:03',
    validity: '2026-10-25 至 2027-10-24',
    signedAt: '2026-10-29 10:32:15',
    verificationAt: '2026-10-25 17:20:16',
    verificationAmount: '0.00 / 154,545.67',
    shippedAt: '2026-10-26 09:20:00',
    remark: '总部统一采购',
    si: '华北金融SI',
    orderType: '协议产品',
    verificationStatus: '核销成功',
    orderStatus: '已完成',
    contractStatus: '生效中',
    failureStatus: '—',
    failureOpinion: '—',
    failureReason: '—',
    pending: false
  }),
  createCustomerOrder({
    contractNo: 'HT2026102405103',
    contractType: '普通采购',
    productCode: 'MTM-T24I30',
    productName: 'ThinkVision T24i-30',
    unitPrice: 45592.24,
    quantity: 1,
    paymentMethod: '银行转账',
    payableAmount: 45592.24,
    paidAmount: 0,
    paymentAt: '—',
    logisticsStatus: '待发货',
    buyerName: '王志远',
    deliverToName: '海州市政务服务中心',
    soldToName: '海州数科有限公司',
    poNo: 'B2026102405103001X',
    soNo: 'SO2026102405103',
    dealerType: '渠道',
    purchasingUnit: '海州市政务服务中心',
    orderedAt: '2026-10-24 10:42:50',
    validity: '2026-10-24 至 2027-04-30',
    signedAt: '—',
    verificationAt: '',
    verificationAmount: '45,592.24 / 45,592.24',
    shippedAt: '—',
    remark: '政务大厅升级项目',
    si: '海州数科SI',
    orderType: '普通产品',
    verificationStatus: '未核销',
    orderStatus: '待付款',
    contractStatus: '签署中',
    failureStatus: '—',
    failureOpinion: '—',
    failureReason: '—',
    pending: true
  }),
  createCustomerOrder({
    contractNo: 'HT2026102304932',
    contractType: '协议采购',
    productCode: 'MTM-S660-512',
    productName: '扬天S660 一体机',
    unitPrice: 43135,
    quantity: 2,
    paymentMethod: '授信支付',
    payableAmount: 86270,
    paidAmount: 0,
    paymentAt: '—',
    logisticsStatus: '异常暂停',
    buyerName: '赵明宇',
    deliverToName: '南岭通信服务有限公司',
    soldToName: '南岭通信渠道中心',
    poNo: 'B2026102304932001X',
    soNo: 'SO2026102304932',
    dealerType: '渠道',
    purchasingUnit: '南岭通信服务有限公司',
    orderedAt: '2026-10-23 09:08:21',
    validity: '2025-10-23 至 2026-10-22',
    signedAt: '—',
    verificationAt: '',
    verificationAmount: '86,270.00 / 86,270.00',
    shippedAt: '—',
    remark: '待确认收货地址',
    si: '南岭通信SI',
    orderType: '协议产品',
    verificationStatus: '未核销',
    orderStatus: '订单异常',
    contractStatus: '已到期',
    failureStatus: '—',
    failureOpinion: '—',
    failureReason: '—',
    pending: true
  }),
  createCustomerOrder({
    contractNo: 'HT2026102203821',
    contractType: '协议采购',
    productCode: 'CTO-E77S-016',
    productName: 'ThinkCentre E77s',
    unitPrice: 32060,
    quantity: 10,
    paymentMethod: '财政支付',
    payableAmount: 320600,
    paidAmount: 0,
    paymentAt: '—',
    logisticsStatus: '未生成',
    buyerName: '周文博',
    deliverToName: '西川理工大学',
    soldToName: '西川教育科技有限公司',
    poNo: 'B2026102203821001X',
    soNo: '—',
    dealerType: '渠道',
    purchasingUnit: '西川理工大学',
    orderedAt: '2026-10-22 17:25:41',
    validity: '2026-10-22 至 2027-10-21',
    signedAt: '—',
    verificationAt: '',
    verificationAmount: '320,600.00 / 320,600.00',
    shippedAt: '—',
    remark: '预算校验失败',
    si: '西川教育SI',
    orderType: '协议产品',
    verificationStatus: '未核销',
    orderStatus: '下单失败',
    contractStatus: '签署失败',
    failureStatus: '未处理',
    failureOpinion: '—',
    failureReason: '订单创建失败：产品库存校验未通过',
    pending: true
  })
]

const EMPTY_FILTERS = {
  number: '',
  name: '',
  verificationStatus: '全部',
  customerType: '全部',
  orderType: '协议产品',
  orderStart: '',
  orderEnd: '',
  verificationStart: '',
  verificationEnd: ''
}

const TAB_ORDER_START = {
  customer: '2026-07-31',
  latest: '2026-08-07',
  failed: '2026-08-07'
}

export function createCustomerOrderFilters(tab = 'customer') {
  const activeTab = normalizeCustomerOrderTab(tab)
  return {
    ...EMPTY_FILTERS,
    orderType: activeTab === 'pending' ? '全部' : EMPTY_FILTERS.orderType,
    orderStart: TAB_ORDER_START[activeTab] || ''
  }
}

export function findCustomerOrder(poNo) {
  const reference = Array.isArray(poNo) ? poNo[0] : poNo
  return CUSTOMER_ORDERS.find(order => order.poNo === reference)
}

function normalize(value) {
  return String(value || '').trim().toLowerCase()
}

export function queryCustomerOrders(options = {}) {
  const tab = normalizeCustomerOrderTab(options.tab)
  const filters = { ...createCustomerOrderFilters(tab), ...(options.filters || {}) }
  const pageSize = Math.max(1, Number(options.pageSize) || 6)
  const page = Math.max(1, Number(options.page) || 1)

  if (filters.orderStart && filters.orderEnd && filters.orderStart > filters.orderEnd) {
    return { items: [], total: 0, page, pageSize, error: '下单开始日期不能晚于结束日期。' }
  }
  if (filters.verificationStart && filters.verificationEnd && filters.verificationStart > filters.verificationEnd) {
    return { items: [], total: 0, page, pageSize, error: '核销开始日期不能晚于结束日期。' }
  }

  let rows = [...CUSTOMER_ORDERS]
  if (tab === 'pending') rows = rows.filter(row => row.pending)
  if (tab === 'unpaid') rows = rows.filter(row => row.orderStatus === '待付款')
  if (tab === 'abnormal') rows = rows.filter(row => row.orderStatus === '订单异常')
  if (tab === 'failed') rows = rows.filter(row => row.orderStatus === '下单失败')

  const number = normalize(filters.number)
  const name = normalize(filters.name)
  const verificationStatus = filters.verificationStatus === '已核销' ? '核销成功' : filters.verificationStatus
  rows = rows.filter((row) => {
    const date = row.time.slice(0, 10)
    const verificationDate = row.verificationAt ? row.verificationAt.slice(0, 10) : ''
    return (!number || normalize(row.poNo).includes(number))
      && (!name || normalize(`${row.customer} ${row.si} ${row.soldToName}`).includes(name))
      && (verificationStatus === '全部' || row.verificationStatus === verificationStatus)
      && (filters.customerType === '全部' || row.customerType === filters.customerType)
      && (filters.orderType === '全部' || row.orderType === filters.orderType)
      && (!filters.orderStart || date >= filters.orderStart)
      && (!filters.orderEnd || date <= filters.orderEnd)
      && (!filters.verificationStart || (verificationDate && verificationDate >= filters.verificationStart))
      && (!filters.verificationEnd || (verificationDate && verificationDate <= filters.verificationEnd))
  })

  const total = rows.length
  const start = (page - 1) * pageSize
  return { items: rows.slice(start, start + pageSize), total, page, pageSize, error: '' }
}
