<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, reactive, ref, watch } from 'vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import ChannelModal from './ChannelModal.vue'
import DataTable from '@/components/content/DataTable.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import FilterField from './ChannelField.vue'
import ChannelOptionPicker from './ChannelOptionPicker.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import Pagination from './ChannelPagination.vue'
import {
  MOCK_EFFECT,
  MOCK_ORDERS,
  MOCK_PLANS,
  MOCK_PLAN_ADDRS,
  MOCK_PLAN_CODES,
  MOCK_MEDIA
} from './fixtures'
import { downloadXlsx } from './xlsx.js'
import { buildInsightExport } from './insight.js'
import { codeResultRows } from './code-results.js'
import { readTemplateRows } from './templateParser.js'

type View = 'main' | 'orders' | 'plans' | 'detail' | 'create'
type Plan = (typeof MOCK_PLANS)[number]
type Media = (typeof MOCK_MEDIA)[number]
type ToastType = 'success' | 'error' | 'warning' | 'info'
const toastIcons: Record<ToastType, string> = { success: '✓', error: '✕', warning: '!', info: 'i' }
const toast = ref<{ text: string; type: ToastType } | null>(null)
let toastTimer: number | undefined
let active = true
let activation = 0

function notify(text: string, type: ToastType = 'info') {
  if (!active || !text) return
  window.clearTimeout(toastTimer)
  toast.value = { text, type }
  toastTimer = window.setTimeout(() => { toast.value = null }, 3000)
}

function deactivate() {
  active = false
  activation++
  window.clearTimeout(toastTimer)
  toast.value = null
}

onActivated(() => { active = true })
onDeactivated(deactivate)
onBeforeUnmount(deactivate)

const busy = reactive<Record<string, boolean>>({})
async function withBusy(key: string, fn: () => void, delay = 350) {
  if (busy[key]) return
  const started = activation
  busy[key] = true
  try {
    await new Promise((resolve) => setTimeout(resolve, delay))
    if (active && activation === started) fn()
  } finally {
    busy[key] = false
  }
}
const moreFilters = ref(false)
const numericKeys = new Set(['pv','uv','stay','bounce','orders','goods','amount','mallReg','communityReg','memberReg','serviceReg','enterpriseReg','cartClicks','cartUsers','buyNowClicks','buyNowUsers','checkoutClicks','checkoutUsers','payUsers','submitGoods','qty'])
const tableColumns = computed(() => columns.value.map(([key,label]) => ({key,label,align: numericKeys.has(key) ? 'right' as const : 'left' as const,width: key==='plan' || key==='skuName' ? '220px' : '140px',format:(value:unknown)=>display(value as string|number,key)})))
const tableRows = computed(() => pagedRows.value.map((row,i)=>({...row,_key:String((page.value-1)*listPageSize.value+i)})))
const pageRoot = ref<HTMLElement | null>(null)
const view = ref<View>('main')
const titles: Record<View, string> = {
  main: '渠道监测码管理',
  orders: '转化订单明细',
  plans: '广告计划列表',
  detail: '广告计划详情',
  create: '新建监测码'
}
const page = ref(1)
const channelPageSize = 20
const orderPageSize = ref(10)
const listPageSize = computed(() => (view.value === 'orders' ? orderPageSize.value : channelPageSize))
const plans = ref(MOCK_PLANS.map((x) => ({ ...x })))
const medias = ref(MOCK_MEDIA.map((x) => ({ ...x })))
const codes = ref(MOCK_PLAN_CODES.map((x) => ({ ...x })))
const addresses = ref(MOCK_PLAN_ADDRS.map((x) => ({ ...x })))
const planAddresses = new Map<string, typeof MOCK_PLAN_ADDRS>()
const editingPlanName = ref('')
const activePlan = ref<Plan | null>(null)
const selection = ref<string[]>([])
const filterError = ref('')
const defaults = () => ({
  unit: '',
  plan: '',
  media: '',
  code: '',
  port: '',
  from: '2026-05-23',
  to: '2026-06-03'
})
const draft = reactive(defaults())
const applied = ref(defaults())
const filterKeys = ['unit', 'plan', 'media', 'code', 'port'] as const
const filterLabels = {
  unit: '业务单元',
  plan: '广告计划',
  media: '媒体',
  code: '监测码',
  port: '端口'
}
type FilterKey = typeof filterKeys[number]
type FilterItem = FilterKey | 'date'
const filterPanel = ref<HTMLElement | null>(null)
const filterWidth = ref(1200)
let filterObserver: ResizeObserver | undefined
watch(filterPanel, element => {
  filterObserver?.disconnect()
  if (!element) return
  filterObserver = new ResizeObserver(([entry]) => { if (entry) filterWidth.value = entry.contentRect.width })
  filterObserver.observe(element)
})
onBeforeUnmount(() => filterObserver?.disconnect())
const filterColumns = computed(() => filterWidth.value >= 1040 ? 4 : filterWidth.value >= 720 ? 2 : 1)
const allFilterItems = computed<FilterItem[]>(() => view.value === 'orders'
  ? ['unit','plan','port','media','code','date']
  : ['unit','plan','media','code','date'])
const filterItemSpan = (key: FilterItem) => key === 'date' ? Math.min(2,filterColumns.value) : 1
const defaultFilterCount = computed(() => {
  let slots = 0
  let count = 0
  for (const key of allFilterItems.value) {
    slots += filterItemSpan(key)
    if (slots > filterColumns.value * 2) break
    count++
  }
  return count
})
const hasAdvancedFilters = computed(() => defaultFilterCount.value < allFilterItems.value.length)
const visibleFilterItems = computed(() => moreFilters.value ? allFilterItems.value : allFilterItems.value.slice(0,defaultFilterCount.value))
const hiddenFilterCount = computed(() => allFilterItems.value.slice(defaultFilterCount.value).filter(key => key === 'date'
  ? applied.value.from !== defaults().from || applied.value.to !== defaults().to
  : Boolean(applied.value[key])).length)
const filterActionColumn = computed(() => {
  const columns = filterColumns.value
  let used = 0
  let lastRowItems = 0
  for (const key of visibleFilterItems.value) {
    if (used % columns === 0) lastRowItems = 0
    used += filterItemSpan(key)
    lastRowItems++
  }
  const remaining = columns - used % columns
  const available = remaining * ((filterWidth.value - (columns - 1) * 12) / columns) + (remaining - 1) * 12
  return used % columns && lastRowItems <= 2 && available >= (hasAdvancedFilters.value ? 252 : 136) ? `span ${remaining}` : '1 / -1'
})
const effectColumns = [
  ['date', '日期'],
  ['site', '站点名称'],
  ['unit', '业务单元'],
  ['plan', '广告计划'],
  ['port', '端口'],
  ['media', '媒体'],
  ['code', '监测码'],
  ['pv', 'pv'],
  ['uv', 'uv'],
  ['stay', '人均停留时间(s)'],
  ['bounce', '跳出率'],
  ['orders', '支付订单数'],
  ['goods', '支付商品数(台)'],
  ['amount', '支付金额'],
  ['mallReg', '商城注册数'],
  ['communityReg', '社区注册数'],
  ['memberReg', '会员中心注册数'],
  ['serviceReg', '服务注册数'],
  ['enterpriseReg', '企业购注册数'],
  ['cartClicks', '加购点击次数'],
  ['cartUsers', '加购点击人数'],
  ['buyNowClicks', '立即购买点击次数'],
  ['buyNowUsers', '立即购买点击人数'],
  ['checkoutClicks', '去结算点击次数'],
  ['checkoutUsers', '去结算点击人数'],
  ['payUsers', '支付用户数'],
  ['submitGoods', '提交商品数']
]
const orderColumns = [
  ['date', '日期'],
  ['unit', '业务单元'],
  ['plan', '广告计划'],
  ['port', '端口'],
  ['media', '媒体'],
  ['code', '监测码'],
  ['orderNo', '主订单号'],
  ['payTime', '支付时间'],
  ['sku', '商品编码'],
  ['skuName', '商品名称'],
  ['pg', '产品组'],
  ['pgName', '产品组名称'],
  ['cat1', '一级品类'],
  ['cat2', '二级品类'],
  ['qty', '销量'],
  ['amount', '销售额']
]
const columns = computed(() => (view.value === 'orders' ? orderColumns : effectColumns))
type Row = Record<string, string | number>
const sourceRows = computed<Row[]>(() => (view.value === 'orders' ? MOCK_ORDERS : MOCK_EFFECT))
const filteredRows = computed(() =>
  sourceRows.value.filter(
    (row) =>
      filterKeys.every(
        (k) => !applied.value[k] || String(row[k === 'unit' && view.value === 'main' ? 'site' : k] ?? '') === applied.value[k]
      ) &&
      (!applied.value.from || String(row.date) >= applied.value.from) &&
      (!applied.value.to || String(row.date) <= applied.value.to)
  )
)
const pagedRows = computed(() =>
  filteredRows.value.slice((page.value - 1) * listPageSize.value, page.value * listPageSize.value)
)
const detailCodes = computed(() => codes.value.filter((c) => c.plan === activePlan.value?.name))
const options = (key: string) => [
  ...new Set(sourceRows.value.map((row) => String(row[key === 'unit' && view.value === 'main' ? 'site' : key] || '')).filter(Boolean))
]
const isFixedFilter = (key: FilterKey) => key === 'port' || (key === 'unit' && view.value === 'main')
function filterOptions(key: FilterKey) {
  const values = key === 'port' ? ['pc', 'wap', '小程序']
    : key === 'unit' && view.value === 'main' ? ['商城站', '联想商城'] : options(key)
  const items = values.map(value => ({ value, label: value }))
  return isFixedFilter(key) ? [{ value: '', label: '所有' }, ...items] : items
}
const mediaPickerOptions = computed(() => medias.value.map(media => ({
  value: media.name,
  label: media.name,
  searchText: `${media.code} ${media.group}`,
  meta: `${media.group} · ${media.isSem ? 'SEM' : '非SEM'}`
})))
const pageLoading = ref(false)
const pageError = ref('')
let queryTimer: number | undefined
function validateDates(): boolean {
  filterError.value = ''
  if (!draft.from || !draft.to) { filterError.value = '请选择完整的起止日期'; return false }
  if (draft.from > draft.to) { filterError.value = '开始日期不能晚于结束日期，请调整后重试'; return false }
  return true
}
function query() {
  if (!validateDates()) { notify(filterError.value, 'error'); return }
  pageLoading.value = true
  pageError.value = ''
  window.setTimeout(() => {
    applied.value = { ...draft }
    page.value = 1
    pageLoading.value = false
  }, 380)
}
function scheduleQuery() {
  window.clearTimeout(queryTimer)
  queryTimer = window.setTimeout(() => query(), 350)
}
function retryQuery() { pageError.value = ''; query() }
function reset() {
  Object.assign(draft, defaults())
  filterError.value = ''
  applied.value = { ...draft }
  page.value = 1
  notify('筛选条件已重置', 'success')
}
const filterMemory = { main: { draft: defaults(), applied: defaults(), page: 1 }, orders: { draft: defaults(), applied: defaults(), page: 1 } }
const viewMemory: Partial<Record<View,{page:number;scroll:number}>> = {}
const createParent = ref<View>('main')
const headerDescription = computed(() => {
  if (view.value === 'detail') return activePlan.value ? `广告计划 · ${activePlan.value.name}` : '维护计划信息、投放地址，并可为该计划生成新的监测码。'
  if (view.value === 'orders') return '渠道转化数据的下一层订单明细，可继续下钻到单个订单。'
  if (view.value === 'plans') return '维护广告计划与投放地址；点击计划名进入详情查看监测码。'
  return '此页面使用演示数据，刷新后恢复初始状态。'
})
const parentView = computed<View>(() => view.value === 'detail' ? 'plans' : view.value === 'create' ? createParent.value : 'main')
const backLabel = computed(() => view.value === 'detail' ? '返回列表' : '返回')
const formSnapshot = ref('')
const planSnapshot = ref('')
const dirtyDetail = computed(() => view.value === 'detail' && JSON.stringify(activePlan.value) !== planSnapshot.value)
const dirtyCreate = computed(() => view.value === 'create' && !singleResult.value && !batchSubmitted.value && Boolean(form.name || form.start || form.end || form.url || form.media || form.keywords || selectedFile.value) && JSON.stringify({ form, mode: createMode.value }) !== formSnapshot.value)
let pendingNavigation: (() => void) | null = null
function saveViewContext() {
  viewMemory[view.value] = { page: page.value, scroll: pageRoot.value?.closest('.page-content')?.scrollTop || 0 }
  if (view.value === 'main' || view.value === 'orders') filterMemory[view.value] = { draft: { ...draft }, applied: { ...applied.value }, page: page.value }
}
async function renderView(target: View, drill = false) {
  saveViewContext(); view.value = target; page.value = viewMemory[target]?.page || 1; filterError.value = ''
  if (target === 'main' || target === 'orders') {
    if (drill && target === 'orders') { const shared = { ...filterMemory.main.applied, unit: '', port: '' }; filterMemory.orders = { draft: { ...shared }, applied: { ...shared }, page: 1 }; viewMemory.orders = { page: 1, scroll: 0 } }
    Object.assign(draft, filterMemory[target].draft); applied.value = { ...filterMemory[target].applied }; page.value = filterMemory[target].page
  }
  await nextTick(); pageRoot.value?.focus({ preventScroll: true }); pageRoot.value?.closest('.page-content')?.scrollTo({ top: viewMemory[target]?.scroll || 0, behavior: 'instant' })
}
function go(target: View, drill = false) {
  if (target === view.value) return
  const navigate = () => { void renderView(target, drill) }
  if (dirtyCreate.value || dirtyDetail.value) { pendingNavigation = navigate; showModal('leave'); return }
  navigate()
}
function backToParent() { go(parentView.value) }
function leaveDraft() { modalOpen.value = false; const next = pendingNavigation; pendingNavigation = null; next?.() }
function stayDraft() { modalOpen.value = false; pendingNavigation = null }

const detailEntryMode = ref<'media' | 'sem' | null>(null)
function openPlan(plan: Plan, entryMode: typeof detailEntryMode.value = null) {
  detailEntryMode.value = entryMode
  editingPlanName.value = plan.name
  if (!planAddresses.has(plan.name)) planAddresses.set(plan.name, MOCK_PLAN_ADDRS.map(x => ({ ...x })))
  addresses.value = planAddresses.get(plan.name)!
  activePlan.value = { ...plan, ports: [...plan.ports] }
  planSnapshot.value = JSON.stringify(activePlan.value)
  viewMemory.detail = { page: 1, scroll: 0 }
  go('detail')
}

function display(value: string | number | undefined, key: string) {
  if (value === '' || value == null) return '—'
  if (key === 'bounce') return `${(Number(value) * 100).toFixed(2)}%`
  if (key === 'amount') return Number(value).toFixed(2)
  return typeof value === 'number' ? value.toLocaleString('zh-CN') : value
}
const insightBusy = ref(false)
async function refreshInsight() {
  insightBusy.value = true
  await new Promise((r) => setTimeout(r, 500))
  insightBusy.value = false
  notify('AI 解读已按当前筛选重新生成', 'success')
}
const analysis = computed(() =>
  buildInsightExport(filteredRows.value, {
    unit: applied.value.unit || '所有',
    plan: applied.value.plan || '所有',
    media: applied.value.media || '所有',
    code: applied.value.code || '所有',
    dateFrom: applied.value.from,
    dateTo: applied.value.to
  })
)
function exportData() {
  if (!filteredRows.value.length) { notify('当前筛选范围没有数据，暂无可导出内容', 'warning'); return }
  void withBusy('export', () => {
    const cols = columns.value
    const sheets = [
      { name: view.value === 'main' ? '渠道转化数据明细' : '订单明细', rows: [cols.map((c) => c[1]), ...filteredRows.value.map((r) => cols.map((c) => r[c[0]] ?? ''))] }
    ]
    if (view.value === 'main')
      sheets.unshift({ name: 'AI解读', rows: [['解读范围', analysis.value.scope], ['总览', analysis.value.summary], ['环比对比', analysis.value.cmp], ['同比对比', analysis.value.yoy], ['趋势', analysis.value.trend], ['异动', analysis.value.mov], ['口径说明', analysis.value.note]] })
    if (view.value === 'orders') {
      const scope = filterKeys.filter(key => applied.value[key]).map(key => `${filterLabels[key]} ${applied.value[key]}`)
      scope.push(`${applied.value.from} ~ ${applied.value.to}`)
      sheets.unshift({ name: '导出说明', rows: [['数据来源', '转化订单明细（渠道转化数据的下一层明细）'], ['筛选范围', scope.join(' · ')], ['明细条数', `${filteredRows.value.length} 笔`], ['导出时间', new Date().toLocaleString('zh-CN')]] })
    }
    const stamp = new Date().toLocaleDateString('zh-CN').replace(/[/]/g, '-')
    const fileName = view.value === 'orders' ? `转化订单明细_${stamp}.xlsx` : `渠道转化数据_${stamp}.xlsx`
    downloadXlsx(sheets, fileName)
    notify(`已导出 ${filteredRows.value.length} 条数据`, 'success')
  })
}
function exportCodes() {
  if (!detailCodes.value.length) { notify('当前计划还没有监测码，暂无可导出内容', 'warning'); return }
  const stamp = new Date().toLocaleString('zh-CN').replace(/[/:]/g, '-').replace(/\s+/g, '_')
  downloadXlsx([{ name: '监测码明细', rows: codeResultRows(detailCodes.value, activePlan.value?.creator || '', { includeStatus: true }) }], `监测码明细_${activePlan.value?.name || '计划'}_${stamp}.xlsx`)
  notify(`已导出 ${detailCodes.value.length} 条监测码明细`, 'success')
}
const createMode = ref<'single' | 'batch'>('single')
const form = reactive({ name: '', port: '', start: '', end: '', url: '', media: '', keywords: '' })
const formError = ref('')
const fieldErrors = reactive<Record<string, string>>({})
const generated = ref<typeof MOCK_PLAN_CODES>([])
const singleResult = ref<(typeof MOCK_PLAN_CODES)[number] | null>(null)
const batchSubmitted = ref(false)
const permBatch = ref(true)
const permRequested = ref(false)
const chosenMedia = computed(() => medias.value.find((m) => m.name === form.media))
function togglePermDemo() {
  permBatch.value = !permBatch.value
  if (!permBatch.value) permRequested.value = false
  notify(permBatch.value ? '已恢复「批量创建监测码」权限（演示）' : '已关闭「批量创建监测码」权限（演示）', 'info')
}
function requestPerm() { permRequested.value = true; notify('权限申请已提交，审批通过后刷新页面生效', 'success') }
function todayStr(): string { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` }
function plusDaysStr(days: number): string { const d = new Date(); d.setDate(d.getDate() + days); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` }
function startCreate() {
  selectedFile.value = null; draggingFile.value = false; previewPage.value = 1
  createParent.value = view.value === 'plans' ? 'plans' : 'main'
  Object.assign(form, { name: '', port: '', start: todayStr(), end: plusDaysStr(30), url: '', media: '', keywords: '' })
  generated.value = []; singleResult.value = null; batchSubmitted.value = false
  batchRows.value = []; autoPlatforms.value = Object.create(null); createMode.value = 'single'; formError.value = ''
  Object.keys(fieldErrors).forEach((k) => delete fieldErrors[k])
  formSnapshot.value = JSON.stringify({ form, mode: createMode.value })
  go('create')
}
function openSinglePlan() {
  const name = singleResult.value?.plan
  const plan = plans.value.find((p) => p.name === name)
  if (plan) openPlan(plan)
}
function continueCreate() {
  Object.assign(form, { name: '', port: '', url: '', media: '', keywords: '' })
  singleResult.value = null; generated.value = []; formError.value = ''
  Object.keys(fieldErrors).forEach((k) => delete fieldErrors[k])
  formSnapshot.value = JSON.stringify({ form, mode: createMode.value })
}
function validUrl(value: string) { try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false } }
function newCode() { return 'Z' + crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase() + 'T000' }
function makeCode(plan: Plan, media: Media, url: string, keyword = '', code = newCode()) {
  const link = new URL(url)
  link.searchParams.set('pmf_group', media.group)
  link.searchParams.set('pmf_medium', media.code)
  link.searchParams.set('pmf_source', code)
  if (keyword) link.searchParams.set('pmf_keyword', keyword)
  return { plan: plan.name, group: media.group, media: media.name + (keyword ? ` / ${keyword}` : ''), addr: url, url: link.toString(), code, start: plan.start, end: plan.end, status: 'active' }
}
const BATCH_TERMINALS = ['pc', 'wap', '小程序']
type BatchRow = { rowNo: number; media: string; terminal: string; addr: string; err: string; bad: string[]; code: string; isNew: boolean }
const batchRows = ref<BatchRow[]>([])
const previewPage = ref(1)
const batchErrExpanded = ref(false)
// 文件中出现的新媒介平台：预览阶段暂存，提交时默认新增入平台库
const autoPlatforms = ref<Record<string, Media>>(Object.create(null))
const PINYIN_BOUNDS: Array<[string, string]> = [['a', '阿'], ['b', '八'], ['c', '嚓'], ['d', '哒'], ['e', '蛾'], ['f', '发'], ['g', '噶'], ['h', '哈'], ['j', '击'], ['k', '喀'], ['l', '垃'], ['m', '妈'], ['n', '拿'], ['o', '哦'], ['p', '啪'], ['q', '期'], ['r', '然'], ['s', '撒'], ['t', '塌'], ['w', '挖'], ['x', '昔'], ['y', '压'], ['z', '匝']]
function pinyinInitial(ch: string): string {
  for (let i = PINYIN_BOUNDS.length - 1; i >= 0; i--) {
    if (ch.localeCompare(PINYIN_BOUNDS[i][1], 'zh-Hans-CN') >= 0) return PINYIN_BOUNDS[i][0]
  }
  return ''
}
function autoPlatformCode(name: string) {
  let base = ''
  for (const ch of name) {
    if (/[0-9]/.test(ch)) base += ch
    else if (/[a-zA-Z]/.test(ch)) base += ch.toLowerCase()
    else if (/[一-鿿]/.test(ch)) base += pinyinInitial(ch)
  }
  base = base.slice(0, 28) || 'new'
  const taken = (c: string) => medias.value.some((m) => m.code === c) || Object.values(autoPlatforms.value).some((m) => m.code === c)
  let code = base
  for (let n = 2; taken(code); n++) code = `${base}${n}`
  return code.slice(0, 32)
}
function registerAutoPlatform(name: string, terminal: string): Media {
  const hit = autoPlatforms.value[name]
  if (hit) return hit
  const m = { name, code: autoPlatformCode(name), group: '', terminal, isSem: false, creator: 'POC测试用户', createdAt: new Date().toLocaleString('zh-CN') } as Media
  autoPlatforms.value[name] = m
  return m
}
function resolveRowMedia(row: BatchRow): Media | null {
  return medias.value.find((m) => m.name === row.media) || autoPlatforms.value[row.media] || null
}
function validateBatchRow({ media, terminal, addr }: { media: string; terminal: string; addr: string }) {
  let err = ''; const bad: string[] = []
  if (!media) { err = '媒介平台未填写'; bad.push('media') }
  else if (!terminal) { err = '投放终端未填写'; bad.push('terminal') }
  else if (!BATCH_TERMINALS.includes(terminal)) { err = `投放终端「${terminal}」不合法，只能填 pc / wap / 小程序（小写）`; bad.push('terminal') }
  else if (!addr) { err = '投放地址未填写'; bad.push('addr') }
  else if (!validUrl(addr)) { err = '请填写完整的 HTTP(S) 投放地址'; bad.push('addr') }
  return { err, bad }
}
function revalidateBatch() {
  autoPlatforms.value = Object.create(null)
  const newTerminals = new Map<string, string>()
  const seen = new Map<string, number>()
  batchRows.value.forEach((r) => {
    const v = validateBatchRow({ media: r.media, terminal: r.terminal, addr: r.addr })
    r.err = v.err; r.bad = v.bad; r.isNew = false
    if (r.err) return
    const existing = medias.value.find((m) => m.name === r.media)
    if (existing) {
      if (existing.terminal !== r.terminal) { r.err = `投放终端「${r.terminal}」与媒介平台不匹配（该平台仅支持 ${existing.terminal}）`; r.bad = ['terminal'] }
    } else {
      const first = newTerminals.get(r.media)
      if (first && first !== r.terminal) { r.err = `新平台「${r.media}」在文件中出现多个投放终端（${first} / ${r.terminal}），请统一后重试`; r.bad = ['terminal'] }
      else { newTerminals.set(r.media, r.terminal); registerAutoPlatform(r.media, r.terminal); r.isNew = true }
    }
    if (!r.err) {
      const key = `${r.media}|${r.terminal}|${r.addr}`
      if (seen.has(key)) { r.err = `与第 ${seen.get(key)} 行重复，请合并或删除`; r.bad = ['media', 'terminal', 'addr'] }
      else seen.set(key, r.rowNo)
    }
  })
}
const newPlatformCount = computed(() => Object.keys(autoPlatforms.value).length)
function validateSharedForm(): string[] {
  fieldErrors.name = ''; fieldErrors.start = ''; fieldErrors.end = ''
  const name = form.name.trim()
  if (!name) fieldErrors.name = '请填写广告计划名称'
  else if (name.length > 250) fieldErrors.name = '名称不能超过 250 字符'
  else if (plans.value.some((p) => p.name === name)) fieldErrors.name = '广告计划名称已存在，请换一个名称'
  if (!form.start) fieldErrors.start = '请选择开始时间'
  if (!form.end) fieldErrors.end = '请选择结束时间'
  else if (form.start && form.end < form.start) fieldErrors.end = '结束时间不能早于开始时间'
  return [fieldErrors.name, fieldErrors.start, fieldErrors.end].filter(Boolean)
}
const batchPreview = computed(() => batchRows.value.map((row) => {
  const media = resolveRowMedia(row)
  const plan = { name: form.name, start: form.start, end: form.end, ports: [row.terminal], creator: 'POC测试用户', createdAt: '' } as Plan
  const result = !row.err && media ? makeCode(plan, media, row.addr, '', row.code) : null
  return { ...row, result, group: media?.group || '', creator: 'POC测试用户' }
}))
const previewRows = computed(() => batchPreview.value.slice((previewPage.value - 1) * 10, previewPage.value * 10))
const badBatchRows = computed(() => batchPreview.value.filter((r) => r.err))
const validBatchCount = computed(() => batchRows.value.filter((r) => !r.err).length)
const fileStatusText = computed(() => {
  if (!selectedFile.value) return '未选择文件（支持 .xlsx / .xls / .csv，单文件 ≤5MB）'
  const size = `${Math.max(1, Math.round(selectedFile.value.size / 1024))} KB`
  if (uploading.value) return `${selectedFile.value.name} · ${size} · 上传解析中…`
  if (!batchRows.value.length) return `${selectedFile.value.name} · ${size} · 请检查文件格式`
  const bad = batchRows.value.length - validBatchCount.value
  return `${selectedFile.value.name} · 解析 ${batchRows.value.length} 行，${bad ? `${bad} 行有问题` : '全部校验通过'}`
})
function focusFirstError(ids: string[]) {
  void nextTick(() => {
    if (!active) return
    for (const id of ids) {
      const element = pageRoot.value?.querySelector<HTMLElement>('#' + id)
      if (element) {
        element.focus()
        element.scrollIntoView({ block: 'center', behavior: 'smooth' })
        return
      }
    }
  })
}
const batchGroup = ref('')
const pendingNewPlatforms = computed(() => Object.values(autoPlatforms.value))
function finalizeBatch() {
  const newOnes = Object.values(autoPlatforms.value)
  if (newOnes.length) medias.value.push(...newOnes.map((m) => ({ ...m })))
  const plan: Plan = { name: form.name.trim(), start: form.start, end: form.end, ports: [...new Set(batchRows.value.map((r) => r.terminal))], creator: 'POC测试用户', createdAt: new Date().toLocaleString('zh-CN') }
  const result = batchPreview.value.map((r) => r.result!)
  planAddresses.set(plan.name, batchRows.value.map((r) => ({ port: r.terminal, url: r.addr })))
  plans.value.unshift(plan); codes.value.push(...result); generated.value = result; batchSubmitted.value = true
  notify(newOnes.length ? `批量创建任务已提交，共 ${result.length} 行，${newOnes.length} 个新平台已收录进平台库` : `批量创建任务已提交，共 ${result.length} 行`, 'success')
}
function confirmBatchGroups() {
  const g = batchGroup.value.trim()
  if (!g) { modalError.value = '请为本批次新平台选择统一的媒介分组'; return }
  pendingNewPlatforms.value.forEach((m) => { m.group = g })
  if (!groups.value.includes(g)) groups.value.push(g)
  closeModal()
  finalizeBatch()
}
function cancelBatchGroups() { closeModal(); notify('已取消收录，批量任务未提交', 'info') }
function submitCreate() {
  formError.value = ''
  if (createMode.value === 'batch') {
    if (!permBatch.value) { notify('当前账号没有「批量创建监测码」权限', 'error'); return }
    revalidateBatch()
    if (!batchRows.value.length) { formError.value = '请先上传模板文件后再提交'; notify(formError.value, 'error'); return }
    if (badBatchRows.value.length) { formError.value = `还有 ${badBatchRows.value.length} 行未通过校验，请按预览中的提示修正后重新上传`; notify(formError.value, 'error'); return }
    const errs = validateSharedForm()
    if (errs.length) { formError.value = `还有 ${errs.length} 项需要修正，已定位到第一处`; notify(formError.value, 'error'); focusFirstError(['create-name', 'create-start', 'create-end']); return }
    void withBusy('submit', () => {
      const newOnes = Object.values(autoPlatforms.value)
      if (newOnes.length) {
        batchGroup.value = ''
        showModal('batchGroup')
        return
      }
      finalizeBatch()
    })
    return
  }
  validateSharedForm()
  fieldErrors.port = ''; fieldErrors.url = ''; fieldErrors.media = ''; fieldErrors.keywords = ''
  if (!form.port) fieldErrors.port = '请选择投放终端'
  const media = chosenMedia.value
  if (!validUrl(form.url)) fieldErrors.url = '请填写有效的 HTTP(S) 投放地址'
  if (!media) fieldErrors.media = '请选择媒介平台'
  else if (form.port && media.terminal !== form.port) fieldErrors.media = '所选媒介平台与投放终端不匹配'
  let keys: string[] = []
  if (media?.isSem) { keys = form.keywords.split(/[,，]/).map((k) => k.trim()).filter(Boolean); if (!keys.length) fieldErrors.keywords = 'SEM 平台需要填写推广单元关键词' } else keys = ['']
  const formErrs = [fieldErrors.name, fieldErrors.start, fieldErrors.end, fieldErrors.port, fieldErrors.url, fieldErrors.media, fieldErrors.keywords].filter(Boolean)
  if (formErrs.length) { formError.value = `还有 ${formErrs.length} 项需要修正，已定位到第一处`; notify(formError.value, 'error'); focusFirstError(['create-name', 'create-start', 'create-end', 'create-port', 'create-url', 'create-media', 'create-keywords']); return }
  if (!media) return
  const { name, start, end, port, url } = form
  void withBusy('submit', () => {
    const plan: Plan = { name: name.trim(), start, end, ports: [port], creator: 'POC测试用户', createdAt: new Date().toLocaleString('zh-CN') }
    const result = keys.map((key) => makeCode(plan, media, url, key))
    planAddresses.set(plan.name, [{ port, url }])
    plans.value.unshift(plan); codes.value.push(...result); generated.value = result; singleResult.value = result[0]
    notify('监测码创建成功', 'success')
  })
}
watch(() => [form.name, form.start, form.end, form.port, form.url, form.media, form.keywords], () => {
  fieldErrors.name = ''; fieldErrors.start = ''; fieldErrors.end = ''; fieldErrors.port = ''; fieldErrors.url = ''; fieldErrors.media = ''; fieldErrors.keywords = ''
})
function exportGenerated() {
  const stamp = new Date().toLocaleString('zh-CN').replace(/[/:]/g, '-').replace(/\s+/g, '_')
  downloadXlsx([{ name: '监测码生成结果', rows: codeResultRows(generated.value, 'POC测试用户') }], `${form.name.trim() || '监测码'}_${stamp}.xlsx`)
  notify('已下载监测码生成结果', 'success')
}
function csvSave(rows: string[][], name: string) {
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function template() {
  csvSave([['媒介平台', '投放终端', '投放地址'], ['# 投放终端只能填 pc / wap / 小程序（全部小写，且须与媒介平台对应）；本行为说明行，上传时自动忽略']], '批量创建监测码_模板.csv')
  notify('模板已下载（CSV）：三列（媒介平台 / 投放终端 / 投放地址）', 'success')
}
const uploading = ref(false)
const selectedFile = ref<{ name: string; size: number } | null>(null)
const draggingFile = ref(false)
const uploadInput = ref<HTMLInputElement | null>(null)
async function upload(event: Event) { await readUpload((event.target as HTMLInputElement).files?.[0]); (event.target as HTMLInputElement).value = '' }
function onFileDrop(event: DragEvent) { draggingFile.value = false; void readUpload(event.dataTransfer?.files?.[0]) }
function clearUpload() { selectedFile.value = null; batchRows.value = []; autoPlatforms.value = Object.create(null); formError.value = ''; previewPage.value = 1; batchErrExpanded.value = false }
async function readUpload(file?: File) {
  formError.value = ''; previewPage.value = 1; batchRows.value = []
  if (!file) return
  selectedFile.value = { name: file.name, size: file.size }
  const ext = file.name.toLowerCase().split('.').pop() || ''
  if (!['csv', 'xlsx', 'xls'].includes(ext)) { formError.value = '仅支持 .csv / .xlsx / .xls 模板文件'; notify(formError.value, 'error'); return }
  if (file.size > 5 * 1024 * 1024) { formError.value = '文件不能超过 5MB'; notify(formError.value, 'error'); return }
  uploading.value = true
  try {
    const rows = await readTemplateRows(file)
    const has = (v: unknown) => String(v == null ? '' : v).trim() !== ''
    if (!rows.length) throw new Error('模板里没有数据行：请至少填写一行「媒介平台 / 投放终端 / 投放地址」。')
    let firstIdx = -1
    for (let i = 0; i < rows.length; i++) { const r0 = rows[i]; if (!r0 || !r0.some(has)) continue; if (String(r0[0] ?? '').trim().charAt(0) === '#') continue; firstIdx = i; break }
    if (firstIdx < 0) throw new Error('模板里没有数据行：请至少填写一行「媒介平台 / 投放终端 / 投放地址」。')
    const head = (rows[firstIdx] || []).map((h) => String(h == null ? '' : h).trim())
    const need = ['媒介平台', '投放终端', '投放地址']
    const miss = need.filter((n) => !head.includes(n))
    if (miss.length) throw new Error(`模板表头缺少列：${miss.join('、')}。请使用页面提供的模板，不要改动表头名称。`)
    const ci = (n: string) => head.indexOf(n)
    const body: Array<{ cells: string[]; rowNo: number }> = []
    for (let i = firstIdx + 1; i < rows.length; i++) { const r = rows[i]; if (!r || !r.some(has)) continue; if (String(r[0] ?? '').trim().charAt(0) === '#') continue; body.push({ cells: r, rowNo: i + 1 }) }
    if (!body.length) throw new Error('模板里没有有效数据行：请至少填写一行「媒介平台 / 投放终端 / 投放地址」。')
    batchRows.value = body.map((item) => {
      const cells = item.cells
      const media = String(cells[ci('媒介平台')] ?? '').trim()
      const terminal = String(cells[ci('投放终端')] ?? '').trim()
      const addr = String(cells[ci('投放地址')] ?? '').trim()
      return { rowNo: item.rowNo, media, terminal, addr, err: '', bad: [], code: newCode(), isNew: false }
    })
    revalidateBatch()
    const bad = batchRows.value.length - validBatchCount.value
    const extra = newPlatformCount.value ? `，含 ${newPlatformCount.value} 个新平台将自动入库` : ''
    notify(bad ? `已解析 ${batchRows.value.length} 行，其中 ${bad} 行需要修正` : `模板解析完成，${batchRows.value.length} 行全部通过校验${extra}`, bad ? 'warning' : 'success')
  } catch (e) {
    formError.value = e instanceof Error ? e.message : '文件读取失败'
    notify(formError.value, 'error')
  } finally { uploading.value = false }
}
const modalOpen = ref(false)
const modalContent = ref<HTMLElement | null>(null)
const modalKind = ref<'media' | 'address' | 'delete' | 'leave' | 'batchGroup'>('media')
watch(modalKind, async () => { if (!modalOpen.value) return; await nextTick(); modalContent.value?.querySelector<HTMLElement>('input, select, button')?.focus() })
const modalTitle = computed(() => ({ media: '媒介平台管理', address: addressIndex.value < 0 ? '添加投放地址' : '编辑投放地址', delete: deleteTitle.value, leave: '放弃未保存的修改？', batchGroup: '维护新平台媒介分组' })[modalKind.value])
const modalSub = computed(() => {
  if (modalKind.value === 'address') return addressIndex.value < 0 ? '投放地址会与媒介平台、监测码参数拼接成完整追踪链接' : '修改后，已生成的监测码链接不会自动更新，需要重新生成'
  if (modalKind.value === 'batchGroup') return '以下媒介平台为本次批量任务新识别，尚未收录。请设置本批次统一的媒介分组，确认后收录进平台库并完成本次任务。'
  return ''
})
const mediaForm = reactive({ name: '', code: '', group: '内部资源', terminal: 'pc', isSem: false })
const mediaErrors = reactive({ name: '', code: '' })
const mediaIndex = ref(-1)
const mediaOperation = ref<'form' | 'delete' | null>(null)
const mediaFormContent = ref<HTMLFormElement | null>(null)
const mediaOperationTitle = computed(() => {
  if (mediaOperation.value === 'delete') return deleteTitle.value
  return mediaIndex.value < 0 ? '新增媒介平台' : '编辑媒介平台'
})
let mediaDeleteIndex = -1
const modalError = ref('')
const groups = ref(['内部资源', '品牌广告', 'SEM投放', '信息流广告'])
const addressForm = reactive({ port: 'pc', url: '' })
const addressIndex = ref(-1)
const deleteAction = ref<(() => void) | null>(null)
const deleteTitle = ref('确认删除')
const deleteText = ref('确认删除所选演示数据？刷新页面可恢复原始数据。')
const deleteExtra = ref('')
const deleteOkText = ref('确认删除')
function showModal(kind: typeof modalKind.value) { modalKind.value = kind; modalError.value = ''; modalOpen.value = true }
function closeModal() { modalOpen.value = false }
async function editMedia(index = -1) {
  mediaIndex.value = index
  mediaErrors.name = ''
  mediaErrors.code = ''
  Object.assign(mediaForm, index < 0 ? { name: '', code: '', group: '内部资源', terminal: 'pc', isSem: false } : medias.value[index])
  mediaOperation.value = 'form'
  await nextTick()
  mediaFormContent.value?.querySelector('input')?.focus({ preventScroll: true })
}
async function saveMedia() {
  const name = mediaForm.name.trim(); const code = mediaForm.code.trim()
  mediaErrors.name = name ? '' : '请填写媒介平台名称'
  mediaErrors.code = code ? '' : '请填写媒介平台编码'
  if (name && code) {
    if (name.length > 50) mediaErrors.name = '媒介平台名称不能超过 50 字符'
    else if (!/^[A-Za-z0-9_-]{2,32}$/.test(code)) mediaErrors.code = '编码仅支持字母、数字、下划线、中划线，2–32 位'
    else if (medias.value.some((m, i) => i !== mediaIndex.value && m.name === name)) mediaErrors.name = '媒介平台名称已存在，请勿重复'
    else if (medias.value.some((m, i) => i !== mediaIndex.value && m.code === code)) mediaErrors.code = '媒介平台编码已存在，请更换编码'
  }
  if (mediaErrors.name || mediaErrors.code) {
    await nextTick()
    mediaFormContent.value?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus()
    return
  }
  const group = mediaForm.group.trim() || '内部资源'
  if (!groups.value.includes(group)) groups.value.push(group)
  const row = { ...mediaForm, name, code, group, creator: 'POC测试用户', createdAt: new Date().toLocaleString('zh-CN') }
  if (mediaIndex.value < 0) medias.value.push(row); else medias.value[mediaIndex.value] = row
  void closeMediaOperation()
  notify(mediaIndex.value < 0 ? '媒介平台已新增' : '媒介平台已保存', 'success')
}
function editAddress(index = -1) { addressIndex.value = index; Object.assign(addressForm, index < 0 ? { port: 'pc', url: '' } : addresses.value[index]); showModal('address') }
function saveAddress() {
  if (!validUrl(addressForm.url)) { modalError.value = '地址需以 http:// 或 https:// 开头，例如 https://www.lenovo.com.cn/'; return }
  if (addressIndex.value < 0) addresses.value.push({ ...addressForm }); else addresses.value[addressIndex.value] = { ...addressForm }
  closeModal(); notify(addressIndex.value < 0 ? '投放地址已添加' : '投放地址已保存', 'success')
}
function confirmDelete(action: () => void, opts?: { title?: string; text?: string; extra?: string; okText?: string }) {
  deleteAction.value = action
  deleteTitle.value = opts?.title || '确认删除'
  deleteText.value = opts?.text || '确认删除所选演示数据？刷新页面可恢复原始数据。'
  deleteExtra.value = opts?.extra || ''
  deleteOkText.value = opts?.okText || '确认删除'
  if (modalOpen.value && modalKind.value === 'media') mediaOperation.value = 'delete'
  else showModal('delete')
}
const planKeyword = ref('')
const planSearchApplied = ref('')
const filteredPlans = computed(() => {
  const q = planSearchApplied.value.trim().toLowerCase()
  if (!q) return plans.value
  return plans.value.filter((p) => p.name.toLowerCase().includes(q) || p.creator.toLowerCase().includes(q) || p.ports.some((t) => t.toLowerCase().includes(q)))
})
const pagedPlans = computed(() => filteredPlans.value.slice((page.value - 1) * channelPageSize, page.value * channelPageSize))
const selectedOutside = computed(() => selection.value.filter((n) => !filteredPlans.value.some((p) => p.name === n)).length)
function searchPlans() {
  planSearchApplied.value = planKeyword.value; page.value = 1
  if (planKeyword.value.trim()) notify(`已按「${planKeyword.value.trim()}」筛选，命中 ${filteredPlans.value.length} 条`, 'info')
}
function resetPlanSearch() { planKeyword.value = ''; planSearchApplied.value = ''; page.value = 1 }
watch(planKeyword, (v) => { if (!v && planSearchApplied.value) resetPlanSearch() })
function deletePlans() {
  if (!selection.value.length) { notify('请先勾选要删除的广告计划', 'warning'); return }
  const n = selection.value.length
  confirmDelete(() => {
    plans.value = plans.value.filter((p) => !selection.value.includes(p.name))
    codes.value = codes.value.filter((c) => !selection.value.includes(c.plan))
    selection.value = []
    page.value = Math.min(page.value, Math.max(1, Math.ceil(filteredPlans.value.length / channelPageSize)))
    notify(`已删除 ${n} 个广告计划及其下属监测码`, 'success')
  }, { title: `删除 ${n} 个广告计划？`, text: '将同时删除这些计划下的投放地址与其监测码。', extra: '删除后已发出的监测码链接将无法继续统计，历史数据仍会保留在报表中。此操作不可撤销。', okText: '确认删除' })
}
const planFieldErrors = reactive<Record<string, string>>({})
function savePlan() {
  if (!activePlan.value) return
  const p = activePlan.value
  planFieldErrors.name = ''; planFieldErrors.start = ''; planFieldErrors.end = ''
  if (!p.name.trim()) planFieldErrors.name = '请填写广告计划名称'
  if (!p.start) planFieldErrors.start = '请选择开始时间'
  if (!p.end) planFieldErrors.end = '请选择结束时间'
  else if (p.start && p.end < p.start) planFieldErrors.end = '结束时间不能早于开始时间'
  const i = plans.value.findIndex((x) => x.name === editingPlanName.value)
  if (!planFieldErrors.name && plans.value.some((x, n) => n !== i && x.name === p.name)) planFieldErrors.name = '广告计划名称已存在，请换一个名称'
  const errs = [planFieldErrors.name, planFieldErrors.start, planFieldErrors.end].filter(Boolean)
  if (errs.length) { notify('还有必填项没填完，请按提示补齐后重试', 'error'); focusFirstError(['plan-name', 'plan-start', 'plan-end']); return }
  void withBusy('savePlan', () => {
    if (i >= 0) {
      const old = plans.value[i].name
      planAddresses.set(p.name, addresses.value)
      if (old !== p.name) planAddresses.delete(old)
      editingPlanName.value = p.name
      plans.value[i] = { ...p }
      codes.value = codes.value.map((c) => c.plan === old ? { ...c, plan: p.name, start: p.start, end: p.end } : c)
    }
    planSnapshot.value = JSON.stringify(activePlan.value)
    notify('计划信息已保存', 'success')
  })
}
const genMode = ref<'media' | 'sem'>('media')
const genAddress = ref('')
const genMedias = ref<string[]>([])
const genKeywords = ref('')
const genSearch = ref('')
const genErrors = reactive<Record<string, string>>({})
const genSection = ref<HTMLElement | null>(null)
const detailSection = ref<HTMLElement | null>(null)
const eligibleMedias = computed(() => medias.value.filter((m) => m.isSem === (genMode.value === 'sem')))
const visibleMedias = computed(() => {
  const q = genSearch.value.trim().toLowerCase()
  if (!q) return eligibleMedias.value
  return eligibleMedias.value.filter((m) => m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q) || m.group.toLowerCase().includes(q))
})
const allVisibleChecked = computed(() => visibleMedias.value.length > 0 && visibleMedias.value.every((m) => genMedias.value.includes(m.name)))
function toggleAllGen(checked: boolean) {
  const visible = visibleMedias.value.map((m) => m.name)
  genMedias.value = checked ? [...new Set([...genMedias.value, ...visible])] : genMedias.value.filter((n) => !visible.includes(n))
}
function switchGenMode(mode: 'media' | 'sem') {
  if (mode === genMode.value) return
  genMode.value = mode; genMedias.value = []; genSearch.value = ''
  notify(mode === 'sem' ? '已切换到 SEM 方式：仅可选 SEM 平台，需填写关键词' : '已切换到常规媒介方式：仅可选非 SEM 平台', 'info')
}
watch(genMode, () => { genMedias.value = []; genSearch.value = '' })
function generate() {
  const p = activePlan.value
  if (!p) return
  genErrors.address = ''; genErrors.media = ''; genErrors.keywords = ''
  const keys = genMode.value === 'sem' ? genKeywords.value.split(/[,，]/).map((k) => k.trim()).filter(Boolean) : ['']
  if (!genAddress.value || !validUrl(genAddress.value)) genErrors.address = '请选择投放地址'
  if (!genMedias.value.length) genErrors.media = '请至少选择一个媒介平台'
  if (genMode.value === 'sem' && !keys.length) genErrors.keywords = '请填写推广单元关键词'
  const errs = [genErrors.address, genErrors.media, genErrors.keywords].filter(Boolean)
  if (errs.length) { notify('还有必填项没填完，请按提示补齐后重试', 'error'); return }
  void withBusy('generate', () => {
    const result = genMedias.value.flatMap((name) => keys.map((k) => makeCode(p, medias.value.find((m) => m.name === name)!, genAddress.value, k)))
    codes.value.push(...result)
    notify(`已生成 ${result.length} 个监测码，可在下方明细中复制链接`, 'success')
    void nextTick(() => detailSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  })
}
function toggleCodeStatus(code: string) {
  const c = codes.value.find((x) => x.code === code)
  if (!c) return
  const disabling = c.status !== 'disabled'
  confirmDelete(() => {
    codes.value = codes.value.map((x) => x.code === code ? { ...x, status: disabling ? 'disabled' : 'active' } : x)
    notify(disabling ? '已停用，链接可访问但不再统计' : '已启用，恢复统计', 'success')
  }, {
    title: `${disabling ? '停用' : '启用'}监测码 ${code}？`,
    text: disabling ? '停用后链接仍可访问，但不再统计新的转化数据。' : '启用后从现在起恢复统计，停用期间的数据不会补算。',
    extra: disabling ? '历史数据会保留，重新启用后从启用时刻继续累计。' : '',
    okText: disabling ? '确认停用' : '确认启用'
  })
}
async function copyText(text: string, successMsg: string) {
  try { await navigator.clipboard.writeText(text); notify(successMsg, 'success') }
  catch { notify('复制失败，请手动选中复制', 'error') }
}
function openWithMode(plan: Plan, mode: 'media' | 'sem') {
  openPlan(plan, mode)
  genMode.value = mode
}
function focusGeneration() {
  const section = genSection.value
  if (!section) return
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  section.focus({ preventScroll: true })
  section.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'start' })
}
function deleteConfirmed() {
  deleteAction.value?.()
  if (mediaOperation.value === 'delete') void closeMediaOperation()
  else closeModal()
}
async function closeMediaOperation() {
  const operation = mediaOperation.value
  const index = operation === 'delete' ? mediaDeleteIndex : mediaIndex.value
  mediaOperation.value = null
  if (operation === 'delete') deleteAction.value = null
  await nextTick()
  if (!modalOpen.value || modalKind.value !== 'media' || mediaOperation.value) return
  const buttons = modalContent.value?.querySelectorAll<HTMLButtonElement>(
    operation === 'delete' ? '.media-delete-button' : '.media-edit-button'
  )
  const target = buttons?.[Math.min(index, buttons.length - 1)] ?? modalContent.value?.querySelector<HTMLButtonElement>('.actions button')
  target?.focus({ preventScroll: true })
}
function deleteAddress(i: number) {
  const a = addresses.value[i]
  const linked = codes.value.filter((c) => c.addr === a.url).length
  confirmDelete(() => { addresses.value.splice(i, 1); notify('投放地址已删除', 'success') }, { title: '删除该投放地址？', text: `删除后该地址关联的 ${linked} 个监测码将无法再拼接链接。`, extra: '已发出的链接仍可访问，但不能在页面继续维护。', okText: '确认删除' })
}
function deleteMedia(i: number) {
  const m = medias.value[i]
  mediaDeleteIndex = i
  confirmDelete(() => { medias.value.splice(i, 1); notify('媒介平台已删除', 'success') }, { title: `删除媒介平台「${m.name}」？`, text: '删除后该平台不能再用于生成新的监测码。', extra: '已生成的监测码与历史数据不受影响，但列表中会显示为已删除平台。', okText: '确认删除' })
}
</script>

<template>
  <section ref="pageRoot" class="channel-page" tabindex="-1" :aria-label="titles[view]">
    <ContentPageHeader :title="titles[view]" :description="headerDescription">
      <template #actions>
        <div v-if="view !== 'main'" class="channel-header-actions">
          <button v-if="view==='create'" class="btn btn-ghost" type="button" @click="togglePermDemo">权限演示</button>
          <button class="btn btn-secondary" type="button" @click="backToParent">{{ backLabel }}</button>
        </div>
      </template>
    </ContentPageHeader>
    <div class="channel-flow">
      <div v-if="view==='detail' && detailEntryMode" class="detail-entry-notice">
        <span>来自广告计划列表 · {{ detailEntryMode === 'sem' ? '添加SEM' : '添加媒介' }}</span>
        <button type="button" class="btn btn-secondary" @click="focusGeneration">前往生成监测码</button>
      </div>
      <section v-if="view==='main'" class="channel-home-entries" data-flow-role="main" aria-label="渠道监测码快捷入口">
        <div class="channel-entry-card channel-entry-card-primary" role="button" tabindex="0" @click="startCreate" @keydown.enter="startCreate">
          <h3 class="entry-title">创建监测码</h3>
          <p class="entry-desc">单个创建或上传模板批量生成追踪链接</p>
          <button type="button" class="btn btn-primary channel-entry-button" @click.stop="startCreate"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" /></svg>新建监测码</button>
        </div>
        <div class="channel-entry-card" role="button" tabindex="0" @click="go('plans')" @keydown.enter="go('plans')">
          <h3 class="entry-title">广告计划列表</h3>
          <p class="entry-desc">维护广告计划、投放地址与该计划的监测码</p>
          <button type="button" class="btn btn-primary channel-entry-button" @click.stop="go('plans')">进入列表</button>
        </div>
      </section>

      <component :is="view==='main' ? 'section' : 'div'" v-if="view==='main'||view==='orders'" :class="view==='main' ? 'panel conversion-section' : 'list-workspace'" data-flow-role="list-workspace">
        <SectionHeader v-if="view==='main'" title="转化数据" description="含渠道转化数据与转化订单明细" />
        <section ref="filterPanel" class="filter-panel" data-flow-role="filters" aria-label="筛选条件">
          <form id="channel-filter-fields" class="filter-grid standard-filter-controls" :style="{'--channel-filter-columns':filterColumns}" @submit.prevent="query">
            <template v-for="key in visibleFilterItems" :key="key">
              <FilterField v-if="key==='date'" label="日期范围" layout="placeholder" group class="date-field" :style="{'grid-column':filterColumns===1?'auto':'span 2'}">
                <div class="filter-date-range" :class="{'filter-date-invalid':filterError}"><span class="filter-date-label" aria-hidden="true">日期范围</span>
                  <span class="filter-date-control" :class="{'is-empty':!draft.from}"><input v-model="draft.from" type="date" aria-label="开始日期" :aria-invalid="!!filterError" :aria-describedby="filterError ? 'channel-filter-error' : undefined" @change="scheduleQuery" /><span v-if="!draft.from" class="filter-date-placeholder" aria-hidden="true">开始日期</span></span>
                  <span class="filter-date-separator" aria-hidden="true">至</span>
                  <span class="filter-date-control" :class="{'is-empty':!draft.to}"><input v-model="draft.to" type="date" aria-label="结束日期" :aria-invalid="!!filterError" :aria-describedby="filterError ? 'channel-filter-error' : undefined" @change="scheduleQuery" /><span v-if="!draft.to" class="filter-date-placeholder" aria-hidden="true">结束日期</span></span>
                </div>
              </FilterField>
              <FilterField v-else :label="filterLabels[key]" layout="placeholder" group>
                <ChannelOptionPicker :id="'channel-filter-' + key" v-model="draft[key]" :label="filterLabels[key]" :placeholder="filterLabels[key]" :fixed="isFixedFilter(key)" :options="filterOptions(key)" @commit="scheduleQuery" />
              </FilterField>
            </template>
            <div class="filter-actions" :style="{'grid-column':filterActionColumn}"><button v-if="hasAdvancedFilters" type="button" class="btn btn-secondary filter-expand" :aria-expanded="moreFilters" aria-controls="channel-filter-fields" @click="moreFilters=!moreFilters">{{ moreFilters ? '收起筛选' : '高级筛选' }}{{ hiddenFilterCount ? '（'+hiddenFilterCount+'）' : '' }}</button><button class="btn btn-secondary" type="button" @click="reset">重置</button><button class="btn btn-primary" type="submit">查询</button></div>
          </form>
          <p v-if="filterError" id="channel-filter-error" class="error" role="alert">{{ filterError }}</p>
        </section>

        <section v-if="view==='main'" class="insight" data-flow-role="summary" :aria-busy="insightBusy" aria-label="AI 解读">
          <div class="insight-head"><span class="ai-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z" fill="currentColor" /></svg></span><SectionHeader title="AI 解读" :description="'解读范围：'+analysis.scope"><template #actions><span class="channel-demo-label">自动生成 · 可复核</span><button class="btn btn-secondary btn-sm" :disabled="insightBusy" @click="refreshInsight">{{ insightBusy ? '正在解读…' : '重新解读' }}</button></template></SectionHeader></div>
          <p class="insight-summary-text" aria-live="polite">{{ analysis.summary }}</p>
          <div class="insight-modules">
            <div class="insight-module"><strong>环比对比（最近完整日 vs 前一有数据日）</strong><p>{{ analysis.cmp }}</p></div>
            <div class="insight-module"><strong>同比对比（仅计划 / 媒体粒度）</strong><p>{{ analysis.yoy }}</p></div>
            <div class="insight-module"><strong>近 7 日趋势</strong><p>{{ analysis.trend }}</p></div>
            <div class="insight-module"><strong>异动提示（|环比| ≥ 20%）</strong><p>{{ analysis.mov }}</p></div>
          </div>
          <p class="insight-note"><strong>口径说明：</strong>{{ analysis.note }}</p>
        </section>

        <ListSurface data-flow-role="main">
          <template #toolbar>
            <SectionHeader v-if="view==='orders'" title="订单明细"><template #meta><span class="muted">共 {{ filteredRows.length }} 笔订单</span></template><template #actions><button class="btn btn-secondary btn-sm" title="当前筛选范围没有数据，暂无可导出内容" :disabled="!filteredRows.length || busy.export" @click="exportData">{{ busy.export ? '导出中…' : '导出' }}</button></template></SectionHeader>
            <SectionHeader v-else title="渠道转化数据"><template #meta><span class="muted">共 {{ filteredRows.length }} 条</span></template><template #actions><button class="btn btn-secondary btn-sm" title="当前筛选范围没有数据，暂无可导出内容" :disabled="!filteredRows.length || busy.export" @click="exportData">{{ busy.export ? '导出中…' : '导出' }}</button></template></SectionHeader>
          </template>
          <div v-if="pageLoading" class="skeleton" aria-label="加载中"><div v-for="i in 6" :key="i" class="skeleton-row"></div></div>
          <div v-else-if="pageError" class="state-card state-error"><strong>数据加载失败</strong><p>{{ pageError }}</p><button class="btn btn-secondary" @click="retryQuery">重新加载</button></div>
          <!-- @vue-generic {Row & { _key: string }} -->
          <DataTable v-else-if="filteredRows.length" :columns="tableColumns" :rows="tableRows" row-key="_key" :caption="view==='orders'?'转化订单明细':'渠道转化数据'">
            <template #cell-code="{row}"><span class="copy-cell">{{ row.code }}<button class="copy-btn" type="button" title="复制监测码" @click="copyText(String(row.code),'监测码已复制到剪贴板')">⧉</button></span></template>
            <template v-if="view==='orders'" #cell-orderNo="{row}"><span class="copy-cell">{{ row.orderNo }}<button class="copy-btn" type="button" title="复制订单号" @click="copyText(String(row.orderNo),'订单号已复制到剪贴板')">⧉</button></span></template>
          </DataTable>
          <div v-else class="state-card"><strong>{{ view==='orders' ? '当前筛选范围没有订单' : '当前筛选范围没有数据' }}</strong><p>{{ view==='orders' ? '订单明细是渠道转化数据的下一层，若汇总层也无数据，说明这批监测码在该时段没有成交。' : '试着放宽日期范围、清空监测码筛选，或重置全部条件。' }}</p><button class="btn btn-secondary" @click="reset">重置筛选</button></div>
          <template #pagination><Pagination v-model:page="page" :page-size="listPageSize" :total="filteredRows.length" :sizes="view==='orders' ? [10,20,50] : []" :unit="view==='orders' ? '笔' : '条'" @update:page-size="orderPageSize=$event" /></template>
        </ListSurface>
        <template v-if="view==='main'">
          <div class="section-divider"></div>
          <div class="order-guide" role="button" tabindex="0" @click="go('orders')" @keydown.enter="go('orders')">
            <div class="order-guide-text"><h3>转化订单明细</h3><p>渠道转化数据的下一层明细：按订单查看支付时间、商品、品类、销量与销售额</p></div>
            <button class="btn btn-secondary" type="button" @click.stop="go('orders')">查看明细数据</button>
          </div>
        </template>
      </component>

      <template v-if="view === 'plans'">
        <section class="filter-panel plan-search" aria-label="搜索广告计划">
          <form class="plan-search-row standard-filter-controls" @submit.prevent="searchPlans">
            <input v-model="planKeyword" type="search" placeholder="搜索计划名称 / 端口 / 创建人" aria-label="搜索广告计划" />
            <div class="actions-group">
              <button class="btn btn-secondary" type="button" @click="resetPlanSearch">重置</button>
              <button class="btn btn-primary" type="submit">查询</button>
            </div>
          </form>
        </section>
        <ListSurface data-flow-role="main">
          <template #toolbar><SectionHeader title="广告计划"><template #meta><span class="muted">{{ selection.length ? `已选 ${selection.length} 项${selectedOutside ? `（其中 ${selectedOutside} 项在其他页或筛选条件外）` : ''} · ` : '' }}共 {{ filteredPlans.length }} 条，每页 {{ channelPageSize }} 条</span></template><template #actions><span class="muted">{{ planSearchApplied ? `已筛选 ${filteredPlans.length} / ${plans.length} 条` : `POC 仅展示 ${plans.length} 条示例数据` }}</span></template></SectionHeader></template>
          <div class="table-scroll" tabindex="0" aria-label="广告计划表格">
            <table class="channel-table">
              <thead><tr>
                <th><input type="checkbox" aria-label="选择本页全部计划" :checked="!!pagedPlans.length && pagedPlans.every((p) => selection.includes(p.name))" @change="selection = ($event.target as HTMLInputElement).checked ? [...new Set([...selection, ...pagedPlans.map((p) => p.name)])] : selection.filter((n) => !pagedPlans.some((p) => p.name === n))" /></th>
                <th>序号</th><th>广告计划名称</th><th>开始时间</th><th>结束时间</th><th>端口</th><th>创建人</th><th>创建时间</th><th>编辑</th>
              </tr></thead>
              <tbody>
                <tr v-for="(plan,i) in pagedPlans" :key="plan.name">
                  <td><input v-model="selection" type="checkbox" :value="plan.name" :aria-label="'选择' + plan.name" /></td>
                  <td>{{ (page-1)*channelPageSize+i+1 }}</td>
                  <td><button class="text-button" :title="plan.name" @click="openPlan(plan)">{{ plan.name }}</button></td>
                  <td>{{ plan.start }}</td><td>{{ plan.end }}</td>
                  <td><span class="port-tags"><span v-for="t in plan.ports" :key="t" class="port-tag">{{ t }}</span></span></td>
                  <td>{{ plan.creator }}</td><td>{{ plan.createdAt }}</td>
                  <td class="row-actions"><button class="text-button" @click="openWithMode(plan, 'media')">添加媒介</button><button class="text-button" @click="openWithMode(plan, 'sem')">添加SEM</button></td>
                </tr>
              </tbody>
            </table>
            <div v-if="!plans.length" class="state-card"><strong>还没有广告计划</strong><p>先创建一个监测码，或从其他系统同步计划后回来维护投放地址。</p><button class="btn btn-primary" @click="startCreate">新建监测码</button></div>
            <div v-else-if="!filteredPlans.length" class="state-card"><strong>没有匹配的广告计划</strong><p>换个计划名称、端口或创建人关键词，或重置筛选后再试。</p><button class="btn btn-secondary" @click="resetPlanSearch">重置筛选</button></div>
          </div>
          <template #pagination><div class="plan-footer"><button class="btn btn-danger" type="button" @click="deletePlans">删除选中（{{ selection.length }}）</button><Pagination v-model:page="page" :page-size="channelPageSize" :total="filteredPlans.length" /></div></template>
        </ListSurface>
      </template>

      <template v-if="view === 'create'">
        <form class="panel" data-flow-role="main" @submit.prevent="submitCreate">
          <div class="create-mode-tabs" role="tablist" aria-label="创建方式">
            <button type="button" role="tab" :aria-selected="createMode==='single'" :class="{'is-active':createMode==='single'}" @click="createMode='single'">单个创建</button>
            <button type="button" role="tab" :aria-selected="createMode==='batch'" :disabled="!permBatch" :class="{'is-active':createMode==='batch'}" @click="createMode='batch'">批量创建</button>
          </div>
          <div class="form-grid form-grid-3">
            <FilterField label="广告计划名称 *" hint="≤250 字符" :class="{'field-invalid':fieldErrors.name}">
              <input id="create-name" v-model="form.name" maxlength="250" placeholder="如：2026 双十一 拯救者拉新" />
              <p v-if="fieldErrors.name" class="err-msg">{{ fieldErrors.name }}</p>
            </FilterField>
            <FilterField label="开始时间 *" :class="{'field-invalid':fieldErrors.start}"><input id="create-start" v-model="form.start" type="date" /><p v-if="fieldErrors.start" class="err-msg">{{ fieldErrors.start }}</p></FilterField>
            <FilterField label="结束时间 *" :class="{'field-invalid':fieldErrors.end}"><input id="create-end" v-model="form.end" type="date" :min="form.start" /><p v-if="fieldErrors.end" class="err-msg">{{ fieldErrors.end }}</p></FilterField>
          </div>
          <template v-if="createMode==='single'">
            <div class="form-grid single-row">
              <FilterField label="投放终端 *" :class="{'field-invalid':fieldErrors.port}">
                <select id="create-port" v-model="form.port"><option value="">请选择</option><option>pc</option><option>wap</option><option>小程序</option></select>
                <p v-if="fieldErrors.port" class="err-msg">{{ fieldErrors.port }}</p>
              </FilterField>
              <FilterField label="投放地址 *" class="single-address" :class="{'field-invalid':fieldErrors.url}"><input id="create-url" v-model="form.url" type="url" placeholder="https://" /><p v-if="fieldErrors.url" class="err-msg">{{ fieldErrors.url }}</p></FilterField>
            </div>
            <FilterField label="媒介平台 *" group :class="{'field-invalid':fieldErrors.media}">
              <div class="create-media-row">
                <ChannelOptionPicker id="create-media" v-model="form.media" label="媒介平台" placeholder="输入名称 / 编码 / 分组搜索" :options="mediaPickerOptions" :invalid="!!fieldErrors.media" :described-by="fieldErrors.media ? 'create-media-error' : undefined" />
                <button class="btn btn-secondary" type="button" @click="showModal('media')">新增平台</button>
              </div>
              <p v-if="fieldErrors.media" id="create-media-error" class="err-msg">{{ fieldErrors.media }}</p>
            </FilterField>
            <FilterField v-if="chosenMedia?.isSem" label="推广单元关键词 *" hint="每个关键词生成独立的监测码和链接" :class="{'field-invalid':fieldErrors.keywords}">
              <input id="create-keywords" v-model="form.keywords" placeholder="多个用英文逗号分隔，如：拯救者,小新" />
              <p v-if="fieldErrors.keywords" class="err-msg">{{ fieldErrors.keywords }}</p>
            </FilterField>
            <div v-if="singleResult" class="notice-success" role="status">
              <strong>监测码创建成功</strong>
              <p>监测码 {{ singleResult.code }} · 已加入计划「{{ singleResult.plan }}」</p>
              <div class="actions-group">
                <button class="btn btn-secondary" type="button" @click="copyText(singleResult.code,'监测码已复制到剪贴板')">复制监测码</button>
                <button class="btn btn-secondary" type="button" @click="copyText(singleResult.url,'链接已复制到剪贴板')">复制链接</button>
                <button class="btn btn-primary" type="button" @click="openSinglePlan">查看计划详情</button>
                <button class="btn btn-secondary" type="button" @click="continueCreate">继续创建</button>
              </div>
            </div>
          </template>
          <template v-else>
            <div v-if="!permBatch" class="notice-warning" role="alert">
              <p>当前账号没有「批量创建监测码」权限。单个创建不受影响；如需批量导入，请申请权限后重试。</p>
              <button v-if="!permRequested" class="btn btn-secondary" type="button" @click="requestPerm">申请权限</button>
              <span v-else class="tag-disabled">审批中 · 预计 1 个工作日</span>
            </div>
            <div v-else-if="batchSubmitted" class="notice-success" role="status">
              <strong>批量创建任务已提交</strong>
              <p>共 {{ generated.length }} 行，任务完成后可下载结果文件查看每个监测码。</p>
              <div class="actions-group"><button class="btn btn-primary" type="button" @click="exportGenerated">下载结果文件</button><button class="btn btn-secondary" type="button" @click="go('plans')">去广告计划列表</button></div>
              <p class="muted naming-rule">结果文件命名规则：{计划名}_{创建时间}.xlsx</p>
            </div>
            <template v-else>
              <div class="notice-info">模板为三列：媒介平台、投放终端、投放地址。投放终端只能填 pc / wap / 小程序（全部小写）；模板默认 .csv 格式，可用 Excel 打开填写后直接上传；上传支持 .xlsx / .xls / .csv，请勿改动表头名称与位置；投放终端与媒介平台需按对应关系填写；媒介平台若不在平台库中，预览标「新增」；提交时需为这批新平台维护所属媒介分组，确认后收录进平台库，无需单独创建；其余字段（计划名、创建人、起止时间）由系统按上方表单补齐。</div>
              <section class="upload-module" aria-label="批量文件导入" :class="{'is-dragging':draggingFile}" @dragover.prevent="draggingFile=true" @dragleave.prevent="draggingFile=false" @drop.prevent="onFileDrop">
                <div class="project-upload-area"><strong>选择本地文件上传</strong><div class="upload-rules"><span>.csv / .xlsx / .xls</span><span>大小 ≤ 5MB</span></div><p>支持将文件拖入此区域。</p><div class="actions-group"><button type="button" class="btn btn-secondary" @click="template">下载模板</button><button type="button" class="btn btn-primary" :disabled="uploading" @click="uploadInput?.click()">{{ selectedFile ? '重新上传' : '上传文件' }}</button></div><input ref="uploadInput" class="visually-hidden" type="file" accept=".csv,.xlsx,.xls" tabindex="-1" aria-label="批量模板文件" :disabled="uploading" @change="upload" /><p class="upload-status" role="status">{{ fileStatusText }}</p></div>
                <div v-if="selectedFile && batchRows.length" class="uploaded-file-state"><div class="validation-metrics" role="status"><span>总记录 <strong>{{ batchRows.length }}</strong></span><span>校验通过 <strong>{{ validBatchCount }}</strong></span><span :class="{'error':validBatchCount!==batchRows.length}">待修正 <strong>{{ batchRows.length-validBatchCount }}</strong></span><span v-if="newPlatformCount">新平台 <strong>{{ newPlatformCount }}</strong></span><button type="button" class="text-button" @click="clearUpload">移除文件</button></div></div>
              </section>
              <div v-if="batchRows.length" class="table-scroll" tabindex="0" aria-label="批量导入预览">
                <table class="channel-table">
                  <thead><tr><th>行号</th><th>广告计划名称</th><th>媒介平台</th><th>投放终端</th><th>投放地址</th><th>创建人</th><th>开始时间</th><th>结束时间</th></tr></thead>
                  <tbody><tr v-for="r in previewRows" :key="r.rowNo"><td>{{ r.rowNo }}</td><td>{{ form.name || '—' }}</td><td :class="{'cell-invalid':r.bad.includes('media')}">{{ r.media }} <span v-if="r.isNew" class="tag tag-info">新增</span></td><td :class="{'cell-invalid':r.bad.includes('terminal')}">{{ r.terminal }}</td><td class="url-cell" :class="{'cell-invalid':r.bad.includes('addr')}" :title="r.addr">{{ r.addr }}</td><td>{{ r.creator }}</td><td>{{ form.start || '—' }}</td><td>{{ form.end || '—' }}</td></tr></tbody>
                </table>
              </div>
              <div v-if="badBatchRows.length" class="batch-err-summary" role="alert"><div><b>共 {{ badBatchRows.length }} 行需要修正：</b></div><div v-for="r in (batchErrExpanded ? badBatchRows : badBatchRows.slice(0, 5))" :key="r.rowNo">第 {{ r.rowNo }} 行：{{ r.err }}</div><div v-if="badBatchRows.length > 5"><button type="button" class="text-button" @click="batchErrExpanded=!batchErrExpanded">{{ batchErrExpanded ? '收起' : `…另有 ${badBatchRows.length-5} 行问题，详见表中标红单元格` }}</button></div></div>
              <Pagination v-if="batchRows.length" v-model:page="previewPage" :page-size="10" :total="batchRows.length" />
            </template>
          </template>
          <p v-if="formError" class="error" role="alert">{{ formError }}</p>
          <div v-if="!singleResult && !batchSubmitted" class="actions"><button class="btn btn-primary" :disabled="uploading || busy.submit" type="submit">{{ busy.submit ? '创建中…' : createMode==='batch' ? '提交批量任务' : '提交创建' }}</button><button type="button" class="btn btn-secondary" @click="backToParent">取消</button></div>
        </form>
      </template>

      <template v-if="view === 'detail' && activePlan">
        <div class="detail-sections" data-flow-role="main">
          <section class="panel" data-flow-role="main">
            <SectionHeader title="计划信息" />
            <div class="form-grid form-grid-4">
              <FilterField label="广告计划名称 *" :class="{'field-invalid':planFieldErrors.name}"><input id="plan-name" v-model="activePlan.name" maxlength="250" /><p v-if="planFieldErrors.name" class="err-msg">{{ planFieldErrors.name }}</p></FilterField>
              <FilterField label="开始时间 *" :class="{'field-invalid':planFieldErrors.start}"><input id="plan-start" v-model="activePlan.start" type="date" /><p v-if="planFieldErrors.start" class="err-msg">{{ planFieldErrors.start }}</p></FilterField>
              <FilterField label="结束时间 *" :class="{'field-invalid':planFieldErrors.end}"><input id="plan-end" v-model="activePlan.end" type="date" /><p v-if="planFieldErrors.end" class="err-msg">{{ planFieldErrors.end }}</p></FilterField>
              <FilterField label="创建人"><input :value="activePlan.creator" readonly /></FilterField>
            </div>
            <p class="muted">结束时间支持二次编辑</p>
            <div class="actions"><button class="btn btn-primary" :disabled="busy.savePlan" @click="savePlan">{{ busy.savePlan ? '保存中…' : '保存' }}</button></div>
          </section>
          <section class="panel" data-flow-role="main">
            <SectionHeader title="投放地址管理"><template #meta><span class="muted">{{ addresses.length }} 个地址</span></template><template #actions><button class="btn btn-primary btn-sm" @click="editAddress()">添加投放地址</button></template></SectionHeader>
            <div v-if="addresses.length" class="table-scroll">
              <table class="channel-table">
                <thead><tr><th>序号</th><th>端口名</th><th>投放地址</th><th>操作</th></tr></thead>
                <tbody><tr v-for="(a, i) in addresses" :key="i"><td>{{ i+1 }}</td><td>{{ a.port }}</td><td class="url-cell" :title="a.url">{{ a.url }}</td><td class="row-actions"><button class="text-button" @click="editAddress(i)">编辑</button><button class="text-button" @click="copyText(a.url,'投放地址已复制到剪贴板')">复制</button><button class="text-button" @click="deleteAddress(i)">删除</button></td></tr></tbody>
              </table>
            </div>
            <div v-else class="state-card"><strong>还没有投放地址</strong><p>监测码的追踪链接由「投放地址 + 媒介平台 + 参数」拼接，先添加至少一个地址。</p><button class="btn btn-primary" @click="editAddress()">添加投放地址</button></div>
          </section>
          <section ref="genSection" class="panel generation-section" tabindex="-1" aria-label="生成监测码" data-flow-role="main">
            <SectionHeader title="生成监测码"><template #actions><div class="create-mode-tabs" role="tablist" aria-label="生成方式"><button type="button" role="tab" :aria-selected="genMode==='media'" :class="{'is-active':genMode==='media'}" @click="switchGenMode('media')">常规媒介</button><button type="button" role="tab" :aria-selected="genMode==='sem'" :class="{'is-active':genMode==='sem'}" @click="switchGenMode('sem')">SEM 投放</button></div></template></SectionHeader>
            <div class="form-grid">
              <FilterField label="投放地址 *" :class="{'field-invalid':genErrors.address}"><select v-model="genAddress"><option value="">请选择</option><option v-for="a in addresses" :key="a.url" :value="a.url">{{ a.port }} · {{ a.url }}</option></select><p v-if="genErrors.address" class="err-msg">{{ genErrors.address }}</p></FilterField>
              <FilterField :label="genMode==='sem' ? '媒介平台 *' : '媒介平台 *'" :hint="genMode==='sem' ? '可多选 · 仅 SEM 平台' : '可多选 · 不含 SEM 平台'" group class="media-choice-field" :class="{'field-invalid':genErrors.media}">
                <div class="media-choice-wrap">
                  <div class="media-choice-tools"><input v-model="genSearch" type="search" placeholder="搜索名称 / 编码 / 分组" aria-label="搜索媒介平台" /><span class="muted">仅按关键词筛选显示，已勾选不会被清除</span><label class="check-all"><input type="checkbox" :checked="allVisibleChecked" @change="toggleAllGen(($event.target as HTMLInputElement).checked)" />全选</label><span class="muted">每个平台生成一个独立监测码</span></div>
                  <div class="media-choices" role="group" aria-label="媒介平台多选"><label v-for="m in visibleMedias" :key="m.code" class="check-item"><input v-model="genMedias" type="checkbox" :value="m.name" /><span class="ci-name">{{ m.name }}</span><span class="ci-meta">{{ m.group }}{{ m.isSem ? ' · SEM' : '' }}</span></label><p v-if="!visibleMedias.length" class="muted">{{ genSearch ? '未找到匹配的媒介平台' : '该方式下没有可用媒介平台，请先在「媒介平台管理」中新增。' }}</p></div>
                  <p v-if="genErrors.media" class="err-msg">{{ genErrors.media }}</p>
                </div>
              </FilterField>
              <FilterField v-if="genMode === 'sem'" label="推广单元关键词 *" hint="每个关键词生成独立的监测码和链接" :class="{'field-invalid':genErrors.keywords}"><input v-model="genKeywords" placeholder="多个用英文逗号分隔，如：拯救者,小新" /><p v-if="genErrors.keywords" class="err-msg">{{ genErrors.keywords }}</p></FilterField>
            </div>
            <div class="actions"><button class="btn btn-primary" :disabled="busy.generate" @click="generate">{{ busy.generate ? '生成中…' : '生成监测码' }}</button><button class="btn btn-secondary" @click="showModal('media')">管理媒介平台</button></div>
          </section>
          <ListSurface data-flow-role="main"><template #toolbar><SectionHeader title="该计划监测码明细"><template #actions><button class="btn btn-secondary" :disabled="!detailCodes.length" @click="exportCodes">导出明细</button></template></SectionHeader></template>
            <div ref="detailSection" class="table-scroll" tabindex="0" aria-label="监测码明细">
              <table class="channel-table">
                <thead><tr><th>序号</th><th>广告计划</th><th>媒介分组</th><th>媒介平台</th><th>投放地址</th><th>监测码</th><th>状态</th><th>开始日期</th><th>结束日期</th><th>操作</th></tr></thead>
                <tbody>
                  <tr v-for="(c,i) in detailCodes" :key="c.code">
                    <td>{{ i+1 }}</td><td>{{ c.plan }}</td><td>{{ c.group }}</td><td>{{ c.media }}</td>
                    <td class="url-cell" :title="c.addr || c.url">{{ c.addr || c.url }}</td>
                    <td><span class="copy-cell">{{ c.code }}<button class="copy-btn" type="button" title="复制监测码" @click="copyText(c.code,'监测码已复制到剪贴板')">⧉</button><button class="copy-btn" type="button" title="复制追踪链接" @click="copyText(c.url,'追踪链接已复制到剪贴板')">🔗</button></span></td>
                    <td><span :class="c.status==='disabled' ? 'tag-disabled' : 'tag-active'" :title="c.status==='disabled' ? '已停用：链接仍可访问，不再统计新转化' : '统计中：正常累计转化数据'">{{ c.status==='disabled' ? '已停用' : '统计中' }}</span></td>
                    <td>{{ c.start }}</td><td>{{ c.end }}</td>
                    <td class="row-actions"><button class="text-button" @click="toggleCodeStatus(c.code)">{{ c.status==='disabled' ? '启用' : '停用' }}</button></td>
                  </tr>
                </tbody>
              </table>
              <div v-if="!detailCodes.length" class="state-card"><strong>该计划还没有监测码</strong><p>选好投放地址与媒介平台后，点上方「生成监测码」。</p></div>
            </div>
          </ListSurface>
        </div>
      </template>
    </div>
    <ChannelModal v-model="modalOpen" :suspended="mediaOperation !== null" :title="modalTitle" :width="modalKind==='media'?'1040px':modalKind==='delete'?'440px':modalKind==='batchGroup'?'720px':'600px'">
      <div ref="modalContent" class="channel-overlay-content">
        <p v-if="modalSub" class="modal-sub">{{ modalSub }}</p>
        <template v-if="modalKind === 'media'">
          <div class="actions"><button class="btn btn-primary" @click="editMedia()">新增平台</button></div>
          <div class="table-scroll" tabindex="0" aria-label="媒介平台列表">
            <table class="channel-table">
              <thead><tr><th>序号</th><th>媒介平台名称</th><th>媒介平台编码</th><th>媒介分组</th><th>投放终端</th><th>是否 SEM</th><th>创建人</th><th>创建时间</th><th>操作</th></tr></thead>
              <tbody><tr v-for="(m, i) in medias" :key="m.code"><td>{{ i+1 }}</td><td>{{ m.name }}</td><td>{{ m.code }}</td><td>{{ m.group }}</td><td>{{ m.terminal }}</td><td>{{ m.isSem ? '是' : '否' }}</td><td>{{ m.creator }}</td><td>{{ m.createdAt }}</td><td class="row-actions"><button class="text-button media-edit-button" @click="editMedia(i)">编辑</button><button class="text-button media-delete-button" @click="deleteMedia(i)">删除</button></td></tr></tbody>
            </table>
          </div>
        </template>
        <form v-else-if="modalKind === 'address'" @submit.prevent="saveAddress">
          <div class="form-grid">
            <FilterField label="投放终端"><select v-model="addressForm.port" :disabled="addressIndex>=0"><option>pc</option><option>wap</option><option>小程序</option></select></FilterField>
            <FilterField label="投放地址 *"><input v-model="addressForm.url" type="url" placeholder="https://" /></FilterField>
          </div>
          <div class="actions"><button class="btn btn-primary" type="submit">{{ addressIndex<0 ? '添加' : '保存' }}</button></div>
        </form>
        <form v-else-if="modalKind==='batchGroup'" @submit.prevent="confirmBatchGroups">
          <FilterField label="本批次新平台统一媒介分组 *" hint="该分组将应用于本批次全部新平台；可从已有分组选择，也可输入新分组名（确认后自动创建）"><input v-model="batchGroup" list="batch-group-options" placeholder="选择或输入分组" /></FilterField>
          <datalist id="batch-group-options"><option v-for="g in groups" :key="g" :value="g" /></datalist>
          <div class="table-scroll" tabindex="0" aria-label="本批次新平台">
            <table class="channel-table">
              <thead><tr><th>媒介平台名称</th><th>平台编码</th><th>投放终端</th><th>媒介分组</th></tr></thead>
              <tbody><tr v-for="m in pendingNewPlatforms" :key="m.code"><td>{{ m.name }}</td><td>{{ m.code }}</td><td>{{ m.terminal }}</td><td>{{ batchGroup || '待设置' }}</td></tr></tbody>
            </table>
          </div>
          <div class="actions"><button class="btn btn-primary" type="submit">确认收录并提交任务</button><button class="btn btn-secondary" type="button" @click="cancelBatchGroups">取消</button></div>
        </form>
        <template v-else-if="modalKind==='leave'"><p>当前页面有未保存的修改，离开后这些修改会丢失。</p><p class="muted">如需保留，请先点「保存」。</p><div class="actions"><button type="button" class="btn btn-secondary" @click="stayDraft">继续编辑</button><button type="button" class="btn btn-primary" @click="leaveDraft">放弃修改并离开</button></div></template>
        <template v-else><p>{{ deleteText }}</p><p v-if="deleteExtra" class="muted">{{ deleteExtra }}</p><div class="actions"><button class="btn btn-secondary" @click="closeModal">取消</button><button class="btn btn-primary" @click="deleteConfirmed">{{ deleteOkText }}</button></div></template>
        <p v-if="modalError" class="error" role="alert">{{ modalError }}</p>
      </div>
    </ChannelModal>
    <ChannelModal :model-value="mediaOperation !== null" :title="mediaOperationTitle" :width="mediaOperation === 'form' ? '600px' : '440px'" @update:model-value="closeMediaOperation">
      <div class="channel-overlay-content">
        <form v-if="mediaOperation === 'form'" ref="mediaFormContent" @submit.prevent="saveMedia">
          <p class="modal-sub">保存后立即出现在创建监测码的可选平台里</p>
          <div class="form-grid">
            <FilterField label="媒介平台名称 *">
              <input v-model="mediaForm.name" placeholder="如：快手信息流" :aria-invalid="!!mediaErrors.name" :aria-describedby="mediaErrors.name ? 'channel-media-name-error' : undefined" @input="mediaErrors.name = ''" />
              <span v-if="mediaErrors.name" id="channel-media-name-error" class="error" role="alert">{{ mediaErrors.name }}</span>
            </FilterField>
            <FilterField label="媒介平台编码 *" hint="编码建议为首字母拼音小写">
              <input v-model="mediaForm.code" placeholder="如：ksxxl" :aria-invalid="!!mediaErrors.code" :aria-describedby="mediaErrors.code ? 'channel-media-code-error' : undefined" @input="mediaErrors.code = ''" />
              <span v-if="mediaErrors.code" id="channel-media-code-error" class="error" role="alert">{{ mediaErrors.code }}</span>
            </FilterField>
            <FilterField label="媒介分组" hint="可从已有分组选择，也可直接输入新分组名（保存后自动创建）"><input v-model="mediaForm.group" list="channel-media-groups" /><datalist id="channel-media-groups"><option v-for="g in groups" :key="g" :value="g" /></datalist></FilterField>
            <FilterField label="投放终端"><select v-model="mediaForm.terminal"><option>pc</option><option>wap</option><option>小程序</option></select></FilterField>
            <FilterField label="是否 SEM" hint="SEM 平台只能在「添加SEM」方式下生成监测码，并需填写关键词"><select v-model="mediaForm.isSem"><option :value="false">否</option><option :value="true">是</option></select></FilterField>
          </div>
          <div class="actions"><button class="btn btn-primary" type="submit">保存平台</button><button class="btn btn-secondary" type="button" @click="closeMediaOperation">返回列表</button></div>
        </form>
        <template v-else>
          <p>{{ deleteText }}</p>
          <p v-if="deleteExtra" class="muted">{{ deleteExtra }}</p>
        </template>
      </div>
      <template v-if="mediaOperation === 'delete'" #footer>
        <button class="btn btn-secondary" type="button" @click="closeMediaOperation">取消</button>
        <button class="btn btn-danger media-delete-confirm" type="button" @click="deleteConfirmed">{{ deleteOkText }}</button>
      </template>
    </ChannelModal>
    <Teleport to="body">
      <div v-if="toast" class="channel-toast" :class="'channel-toast--' + toast.type" :role="toast.type === 'error' ? 'alert' : 'status'">
        <span class="channel-toast__icon" aria-hidden="true">{{ toastIcons[toast.type] }}</span>
        <span>{{ toast.text }}</span>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.channel-toast {
  position: fixed;
  left: 50%;
  top: 72px;
  transform: translateX(-50%);
  background: var(--color-text);
  color: var(--color-surface);
  border-radius: var(--radius-md);
  padding: var(--space-2, 8px) var(--space-3, 12px);
  font-size: var(--text-sm, 13px);
  z-index: 3000;
  box-shadow: var(--shadow-popover);
  display: flex;
  align-items: flex-start;
  gap: var(--space-2, 8px);
  max-width: min(420px, calc(100vw - 40px));
  line-height: 1.5;
}
.channel-toast__icon {
  flex: 0 0 auto;
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 9999px;
  font-size: var(--text-xs, 12px);
  font-weight: 700;
  background: var(--color-primary-subtle);
  color: var(--color-primary-hover);
}
.channel-toast--success .channel-toast__icon { background: var(--color-success-subtle); color: var(--color-success); }
.channel-toast--error .channel-toast__icon { background: var(--color-danger-subtle); color: var(--color-danger); }
.channel-toast--warning .channel-toast__icon { background: var(--color-warning-subtle); color: var(--color-warning); }
.channel-page { min-width:0; width:100%; padding:0; container-type:inline-size; color:var(--color-text); font-size:var(--text-sm,13px); outline:none; }
.channel-page > :deep(.content-page-header) { margin-bottom:var(--space-4,16px); }
.channel-flow { display:grid; gap:var(--space-4,16px); min-width:0; }
.channel-flow > * { min-width:0; margin-block:0; }
.panel { display:grid; gap:var(--space-4,16px); min-width:0; padding:var(--space-5,20px); border:1px solid var(--color-border-subtle); border-radius:var(--radius-md); background:var(--color-surface); }
.list-workspace { display:grid; gap:var(--space-3,12px); min-width:0; }
.list-workspace > * { margin-block:0; }
.filter-panel { display:grid; gap:var(--space-3,12px); padding:var(--space-4,16px); border:1px solid var(--color-border-subtle); border-radius:var(--radius-lg); background:var(--color-surface); }
.filter-grid,.form-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:var(--space-3,12px); align-items:end; min-width:0; }
.form-grid { grid-template-columns:repeat(2,minmax(0,1fr)); margin:0; }
.form-grid-3 { grid-template-columns:repeat(3,minmax(0,1fr)); }
.form-grid-4 { grid-template-columns:repeat(4,minmax(0,1fr)); }
.single-row { grid-template-columns:repeat(4,minmax(0,1fr)); }
.single-address { grid-column:span 3; }
.filter-panel .filter-grid { grid-template-columns:repeat(var(--channel-filter-columns,4),minmax(0,1fr)); }
.date-field { grid-column:span 2; }
.filter-actions { display:flex; justify-content:flex-end; align-items:center; flex-wrap:wrap; gap:var(--space-2,8px); }
.filter-panel .filter-actions { padding:0; }
.filter-panel .filter-actions .btn { height:var(--control-height-md,36px); font-size:var(--text-sm,13px); border-radius:var(--radius-md); }
.filter-date-range { display:grid; grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr); align-items:center; gap:var(--space-2,8px); min-width:0; height:var(--control-height-md,36px); box-sizing:border-box; padding-left:var(--space-3,12px); border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface); }
.filter-date-range.filter-date-invalid { border-color:var(--color-danger); }
.filter-date-label,.filter-date-separator { color:var(--color-text-secondary); font-size:var(--text-sm,13px); white-space:nowrap; }
.filter-date-control { position:relative; display:block; min-width:0; }
.filter-panel .filter-grid .filter-date-control input[type='date'] { border:0 !important; height:calc(var(--control-height-md,36px) - 2px); border-radius:0 !important; background:transparent !important; box-shadow:none !important; padding-left:var(--space-1,4px); }
.filter-date-range:focus-within { border-color:var(--color-primary); box-shadow:var(--focus-ring); }
.filter-date-placeholder { position:absolute; left:var(--space-1,4px); top:50%; transform:translateY(-50%); color:var(--color-text-secondary); font-size:var(--text-sm,13px); pointer-events:none; }
.filter-date-control.is-empty:not(:focus-within) input { color:transparent; }
.filter-date-control:focus-within .filter-date-placeholder { display:none; }
@container (max-width:479px) { .filter-date-range { grid-template-columns:minmax(0,1fr); height:auto; padding:var(--space-2,8px); } .filter-date-separator { display:none; } }
.actions-group,.actions { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-2,8px); }
.actions { justify-content:flex-end; }
.filter-actions .btn { min-width:64px; }
.insight { --channel-ai-border:color-mix(in srgb,var(--color-primary) 18%,var(--color-surface)); position:relative; isolation:isolate; overflow:hidden; display:grid; gap:var(--space-4,16px); padding:var(--space-5,20px); min-width:0; border:1px solid var(--channel-ai-border); border-radius:var(--radius-lg); background:color-mix(in srgb,var(--color-primary) 2%,var(--color-surface)); }
.insight::before,.insight::after { content:''; position:absolute; left:12%; right:12%; height:26%; border-radius:50%; filter:blur(var(--space-6,24px)); opacity:.08; pointer-events:none; z-index:-1; }
.insight::before { top:-20%; background:var(--color-primary); }
.insight::after { bottom:-20%; background:var(--color-info); }
.insight-head { display:flex; align-items:center; gap:var(--space-3,12px); min-width:0; margin:0; padding:0; border:0; background:transparent; }
.insight-head > :deep(.content-section-header) { flex:1; min-width:0; }
.insight-head :deep(.content-section-header__description) { color:var(--color-text-secondary); }
.insight-head :deep(.content-section-header__heading) { padding-left:0; }
.insight-head :deep(.content-section-header__heading::before) { display:none; }
.ai-mark { display:grid; place-items:center; flex:0 0 36px; width:36px; height:36px; border-radius:var(--radius-md); color:var(--color-primary); background:var(--color-surface); border:1px solid var(--channel-ai-border); }
.ai-mark svg { width:24px; height:24px; }
.channel-demo-label { color:var(--color-text-tertiary); font-size:var(--text-xs,12px); white-space:nowrap; }
.insight-summary-text { margin:0; color:var(--color-text); font-size:var(--text-sm,13px); line-height:1.7; }
.insight-modules { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:var(--space-3,12px); }
.insight-module { min-width:0; overflow-wrap:anywhere; padding:var(--space-3,12px) var(--space-4,16px); border:1px solid var(--color-border-subtle); border-radius:var(--radius-md); background:var(--color-surface); }
.insight-module strong { display:block; margin-bottom:var(--space-1,4px); color:var(--color-text); font-size:var(--text-sm,13px); font-weight:600; }
.insight-module p { margin:0; color:var(--color-text-secondary); font-size:var(--text-xs,12px); line-height:1.7; }
.insight-note { margin:0; color:var(--color-text-tertiary); font-size:var(--text-xs,12px); line-height:1.7; }
.insight-note strong { color:var(--color-text-secondary); }
.text-button { display:inline-flex; align-items:center; gap:var(--space-2,8px); padding:0; border:0; background:transparent; color:var(--color-primary); font:inherit; cursor:pointer; text-align:left; }
.text-button:hover { color:var(--color-primary-hover); text-decoration:underline; }
.text-button:focus-visible,.table-scroll:focus-visible { outline:2px solid var(--color-primary); outline-offset:2px; }
.table-scroll { max-width:100%; min-width:0; overflow:auto; }
.channel-table { width:100%; border-collapse:separate; border-spacing:0; table-layout:auto; white-space:nowrap; text-align:left; font-size:var(--text-sm,13px); }
.channel-table :is(th,td) { box-sizing:border-box; padding:var(--space-2,8px) var(--space-4,16px); border:0; border-bottom:1px solid var(--color-border-subtle); vertical-align:middle; }
.channel-table th { height:40px; background:var(--color-surface-subtle); color:var(--color-text-secondary); font-size:var(--text-xs,12px); font-weight:500; }
.channel-table td { height:48px; background:var(--color-surface); font-variant-numeric:tabular-nums; }
.channel-table tbody tr:nth-child(even) td { background:var(--color-surface-subtle); }
.channel-table tbody tr:hover td { background:var(--color-primary-subtle); }
.channel-table .row-actions { display:table-cell; min-width:120px; }
.row-actions > button + button { margin-left:var(--space-3,12px); }
.channel-table:is(:has(.row-actions),:has(.url-cell)) :is(th:last-child,td:last-child) { position:sticky; right:0; box-shadow:-1px 0 0 var(--color-border-subtle); text-align:right; }
.channel-table:is(:has(.row-actions),:has(.url-cell)) th:last-child { z-index:2; }
.channel-page :deep(.cs-data-table) { min-width:max-content; white-space:nowrap; }
.channel-page :deep(.cs-data-table :is(th,td)) { box-sizing:border-box; padding:var(--space-2,8px) var(--space-4,16px); border-right:0; font-variant-numeric:tabular-nums; }
.channel-page :deep(.cs-data-table th) { height:40px; font-weight:500; font-size:var(--text-xs,12px); background:var(--color-surface-subtle); }
.channel-page :deep(.cs-data-table td) { height:48px; }
.channel-page :deep(.cs-data-table tr:nth-child(even) td) { background:var(--color-surface-subtle); }
.channel-page :deep(.cs-data-table tbody tr:hover td) { background:var(--color-primary-subtle); }
.channel-page :deep(.cs-data-table td[data-column='plan']),.channel-page :deep(.cs-data-table td[data-column='skuName']) { max-width:260px; overflow:hidden; text-overflow:ellipsis; }
.channel-page :deep(.cs-list-surface) { border-radius:var(--radius-md); }
.error { margin:0; color:var(--color-danger); line-height:1.6; }
.muted { color:var(--color-text-tertiary); }
.table-scroll[aria-label="批量导入预览"] { max-height:320px; }
.url-cell { max-width:320px; overflow:hidden; text-overflow:ellipsis; }
.create-mode-tabs { display:inline-flex; gap:var(--space-1,4px); padding:var(--space-1,4px); border:1px solid var(--color-border-subtle); border-radius:var(--radius-md); background:var(--color-surface-subtle); }
.create-mode-tabs button { height:32px; padding:0 var(--space-4,16px); border:0; border-radius:var(--radius-sm); background:transparent; color:var(--color-text-secondary); font:inherit; cursor:pointer; }
.create-mode-tabs button.is-active { background:var(--color-surface); color:var(--color-primary); font-weight:500; box-shadow:var(--shadow-surface); }
.create-mode-tabs button:disabled { opacity:.5; cursor:not-allowed; }
.field-invalid :deep(input), .field-invalid :deep(select) { border-color:var(--color-danger) !important; }
.err-msg { margin:var(--space-1,4px) 0 0; color:var(--color-danger); font-size:var(--text-xs,12px); line-height:1.5; }
.cell-invalid { background:color-mix(in srgb,var(--color-danger) 8%,var(--color-surface)) !important; color:var(--color-danger); }
.batch-err-summary { display:grid; gap:var(--space-1,4px); padding:var(--space-3,12px) var(--space-4,16px); border:1px solid color-mix(in srgb,var(--color-danger) 30%,var(--color-border-subtle)); border-radius:var(--radius-md); background:color-mix(in srgb,var(--color-danger) 5%,var(--color-surface)); color:var(--color-danger); font-size:var(--text-sm,13px); line-height:1.7; }
.batch-err-summary .text-button { color:var(--color-primary); }
.media-choice-field { grid-column:1/-1; }
.media-choice-wrap { display:grid; gap:var(--space-2,8px); min-width:0; }
.media-choice-tools { display:flex; align-items:center; gap:var(--space-3,12px); flex-wrap:wrap; }
.media-choice-tools > input[type="search"] { height:var(--control-height-md,36px); width:min(100%,320px); min-width:0; max-width:320px; padding:0 var(--space-3,12px); border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface); color:var(--color-text); font:inherit; }
.check-all { display:inline-flex; align-items:center; gap:var(--space-2,8px); color:var(--color-text-secondary); font-size:var(--text-sm,13px); }
.media-choices { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px 24px; padding:var(--space-3,12px); max-height:180px; overflow:auto; border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface-subtle); }
.media-choices .check-item { display:flex; align-items:center; gap:var(--space-2,8px); min-width:0; font-size:var(--text-sm,13px); }
.media-choices .check-item input { flex:0 0 16px; width:16px; height:16px; padding:0; margin:0; accent-color:var(--color-primary); }
.media-choices .ci-name { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.media-choices .ci-meta { margin-left:auto; color:var(--color-text-tertiary); font-size:var(--text-xs,12px); white-space:nowrap; }
.tag-active, .tag-disabled { display:inline-flex; align-items:center; padding:var(--space-1,4px) var(--space-2,8px); border-radius:var(--radius-sm); font-size:var(--text-xs,12px); }
.tag-active { color:var(--color-success,var(--color-primary)); background:color-mix(in srgb,var(--color-primary) 10%,var(--color-surface)); }
.tag-disabled { color:var(--color-text-tertiary); background:var(--color-surface-subtle); }
.channel-overlay-content { display:grid; gap:var(--space-4,16px); min-width:0; container-type:inline-size; font-size:var(--text-sm,13px); }
.channel-overlay-content .form-grid { grid-template-columns:minmax(0,1fr); }
.channel-overlay-content form { display:grid; gap:var(--space-4,16px); }
.channel-overlay-content .actions { margin:0; }
.channel-overlay-content input:not([type='checkbox']),.channel-overlay-content select { min-width:0; font:inherit; }
.channel-overlay-content .project-field input[aria-invalid='true'],
.channel-overlay-content .project-field input[aria-invalid='true']:focus { border-color:var(--color-danger); }
.channel-overlay-content .project-field input[aria-invalid='true']:focus { box-shadow:0 0 0 2px var(--color-danger-bg); }
.modal-sub { margin:0; color:var(--color-text-tertiary); font-size:var(--text-xs,12px); line-height:1.6; }
@container (max-width:1039px) { .filter-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } .media-choices { grid-template-columns:repeat(2,minmax(0,1fr)); } .form-grid-4 { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@container (max-width:719px) { .filter-grid,.form-grid,.form-grid-3,.form-grid-4,.single-row { grid-template-columns:minmax(0,1fr); } .single-address { grid-column:auto; } .date-field { grid-column:auto; } .insight-modules { grid-template-columns:minmax(0,1fr); } .insight-head { align-items:flex-start; } .channel-demo-label { display:none; } .media-choices { grid-template-columns:minmax(0,1fr); } }
.channel-home-entries { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--space-4,16px); }
.channel-entry-card { display:grid; gap:var(--space-2,8px); align-content:start; min-width:0; padding:var(--space-5,20px); border:1px solid var(--color-border-subtle); border-radius:var(--radius-md); background:var(--color-surface); cursor:pointer; transition:border-color .15s ease, box-shadow .15s ease; }
.channel-entry-card:hover { border-color:var(--color-primary-border); box-shadow:var(--central-module-hover-shadow); }
.channel-entry-card:focus-visible { outline:2px solid var(--color-primary); outline-offset:2px; }
.channel-entry-card-primary { border-color:var(--color-primary-border); }
.entry-title { margin:0; font-size:16px; font-weight:700; color:var(--color-text); }
.entry-desc { margin:0; color:var(--color-text-tertiary); font-size:var(--text-xs,12px); line-height:1.6; }
.channel-entry-button.btn { display:inline-flex; align-items:center; justify-content:center; gap:var(--space-2,8px); justify-self:start; min-width:120px; height:var(--control-height-md,36px); margin-top:var(--space-2,8px); padding:0 var(--space-3,12px); font-size:var(--text-sm,13px); font-weight:500; white-space:nowrap; }
.channel-entry-button svg { flex-shrink:0; width:16px; height:16px; }
@container (max-width:719px) { .channel-home-entries { grid-template-columns:minmax(0,1fr); } .channel-entry-button.btn { width:100%; } }
.detail-sections { display:grid; gap:var(--space-4,16px); min-width:0; }
.conversion-section { border-radius:var(--radius-lg); gap:var(--space-4,16px); }
.section-divider { height:1px; background:var(--color-border-subtle); }
.order-guide { display:flex; align-items:center; justify-content:space-between; gap:var(--space-4,16px); padding:var(--space-4,16px); border:1px solid var(--color-border-subtle); border-radius:var(--radius-md); background:var(--color-surface-subtle); cursor:pointer; transition:border-color .15s ease; }
.order-guide:hover { border-color:var(--color-primary-border); }
.order-guide:focus-visible { outline:2px solid var(--color-primary); outline-offset:2px; }
.order-guide-text h3 { margin:0 0 var(--space-1,4px); font-size:14px; font-weight:600; color:var(--color-text); }
.order-guide-text p { margin:0; color:var(--color-text-tertiary); font-size:var(--text-xs,12px); line-height:1.6; }
.copy-cell { display:inline-flex; align-items:center; gap:var(--space-2,8px); }
.copy-btn { display:inline-grid; place-items:center; width:22px; height:22px; padding:0; border:1px solid var(--color-border-subtle); border-radius:var(--radius-sm); background:var(--color-surface); color:var(--color-text-tertiary); font-size:12px; cursor:pointer; }
.copy-btn:hover { color:var(--color-primary); border-color:var(--color-primary-border); }
.state-card { display:grid; place-items:center; gap:var(--space-2,8px); min-height:160px; padding:var(--space-5,20px); text-align:center; }
.state-card strong { font-size:var(--text-sm,13px); color:var(--color-text); }
.state-card p { margin:0; max-width:420px; color:var(--color-text-tertiary); font-size:var(--text-xs,12px); line-height:1.7; }
.state-error strong { color:var(--color-danger); }
.skeleton { display:grid; gap:var(--space-2,8px); padding:var(--space-4,16px); }
.skeleton-row { height:32px; border-radius:var(--radius-sm); background:linear-gradient(90deg,var(--color-surface-subtle) 25%,var(--color-border-subtle) 37%,var(--color-surface-subtle) 63%); background-size:400% 100%; animation:skeleton-shimmer 1.2s ease infinite; }
@keyframes skeleton-shimmer { 0% { background-position:100% 0; } 100% { background-position:0 0; } }
.plan-search-row { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-3,12px); }
.plan-search-row .actions-group { margin-inline-start:auto; }
.plan-search-row input { min-width:0; flex:1 1 280px; max-width:100%; height:var(--control-height-md,36px); padding:0 var(--space-3,12px); border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface); color:var(--color-text); font:inherit; }
.plan-footer { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3,12px); flex-wrap:wrap; }
.btn-danger { background:var(--color-danger); border-color:var(--color-danger); color:var(--color-on-primary); }
.btn-danger:hover { background:color-mix(in srgb,var(--color-danger) 88%,var(--color-text)); }
.btn-danger.media-delete-confirm:hover { background:color-mix(in srgb,var(--color-danger-subtle) 96%,var(--color-text)); }
.port-tags { display:inline-flex; gap:4px; flex-wrap:wrap; }
.port-tag { display:inline-flex; padding:var(--space-1,4px) var(--space-2,8px); border-radius:var(--radius-sm); background:var(--color-primary-subtle); color:var(--color-primary); font-size:var(--text-xs,12px); }
.notice-success { display:grid; gap:var(--space-2,8px); padding:var(--space-4,16px); border:1px solid color-mix(in srgb,var(--color-success) 35%,var(--color-border-subtle)); border-radius:var(--radius-md); background:color-mix(in srgb,var(--color-success) 6%,var(--color-surface)); }
.notice-success strong { color:var(--color-text); font-size:var(--text-sm,13px); }
.notice-success p { margin:0; color:var(--color-text-secondary); font-size:var(--text-xs,12px); line-height:1.6; }
.notice-warning { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3,12px); flex-wrap:wrap; padding:var(--space-4,16px); border:1px solid color-mix(in srgb,var(--color-warning) 35%,var(--color-border-subtle)); border-radius:var(--radius-md); background:color-mix(in srgb,var(--color-warning) 6%,var(--color-surface)); }
.notice-warning p { margin:0; color:var(--color-text-secondary); font-size:var(--text-xs,12px); line-height:1.6; }
.notice-info { padding:var(--space-3,12px) var(--space-4,16px); border:1px solid var(--color-primary-border); border-radius:var(--radius-md); background:var(--color-primary-subtle); color:var(--color-text-secondary); font-size:var(--text-xs,12px); line-height:1.8; }
.naming-rule { font-size:var(--text-xs,12px); }
.upload-module { overflow:hidden; border:1px solid var(--color-border-subtle); border-radius:var(--radius-md); background:var(--color-surface); }
.upload-module.is-dragging { border-color:var(--color-primary); }
.project-upload-area { display:grid; justify-items:center; gap:var(--space-2,8px); padding:var(--space-5,20px) var(--space-4,16px); text-align:center; }
.project-upload-area strong { font-size:var(--text-sm,13px); font-weight:600; }
.project-upload-area p { margin:0; color:var(--color-text-secondary); font-size:var(--text-xs,12px); }
.upload-rules { display:flex; justify-content:center; flex-wrap:wrap; gap:var(--space-3,12px); color:var(--color-text-tertiary); font-size:var(--text-xs,12px); }
.upload-status { color:var(--color-text-tertiary); font-size:var(--text-xs,12px); }
.uploaded-file-state { overflow:hidden; border-top:1px solid var(--color-border-subtle); }
.validation-metrics { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-5,20px); padding:var(--space-3,12px) var(--space-4,16px); background:var(--color-surface-subtle); font-size:var(--text-xs,12px); color:var(--color-text-secondary); }
.validation-metrics .text-button { margin-left:auto; }
.visually-hidden { position:absolute; width:1px; height:1px; margin:0; padding:0; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
.btn-sm { height:var(--control-height-sm,28px); padding:0 var(--space-3,12px); font-size:var(--text-xs,12px); }
.btn-ghost { background:transparent; border-color:transparent; color:var(--color-text-secondary); }
.btn-ghost:hover { background:var(--color-surface-subtle); }
.filter-panel .filter-actions .filter-expand { background:var(--color-primary-subtle); border-color:var(--color-primary-border); color:var(--color-primary); }
.filter-panel .filter-actions .filter-expand:hover { border-color:var(--color-primary); }
.plan-search-row input::placeholder { color:var(--color-text-secondary); }
.plan-search-row input:focus-visible { outline:none; border-color:var(--color-primary); box-shadow:var(--focus-ring); }
.copy-btn:focus-visible,.create-mode-tabs button:focus-visible { outline:2px solid var(--color-primary); outline-offset:2px; }
@container (720px <= width < 1040px) { .insight-modules { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@container (max-width:479px) { .order-guide { align-items:flex-start; flex-direction:column; } }
@media (prefers-reduced-motion:reduce) { .skeleton-row { animation:none; } }
.check-all { flex:none; white-space:nowrap; }
.media-choice-field :deep(:is(.check-all,.check-item) input[type="checkbox"]) {
  flex:0 0 16px; inline-size:16px; block-size:16px; min-inline-size:16px; margin:0; padding:0;
  accent-color:var(--color-primary);
}
.channel-page :deep(.project-field select),.channel-overlay-content :deep(.project-field select) {
  appearance:none;
  padding-inline-end:var(--space-8,32px) !important;
  background-image:linear-gradient(45deg,transparent 50%,var(--color-text-tertiary) 50%),linear-gradient(135deg,var(--color-text-tertiary) 50%,transparent 50%) !important;
  background-repeat:no-repeat !important;
  background-size:5px 5px !important;
  background-position:calc(100% - 21px) center,calc(100% - 16px) center !important;
}
.create-media-row { display:flex; align-items:flex-start; gap:var(--space-2,8px); }
.create-media-row > :first-child { flex:1; min-width:0; }
.create-media-row > .btn { flex:none; height:var(--control-height-md,36px); }
.insight-module:nth-child(1) { border-color:var(--info-border-blue); background:var(--info-grad-blue); }
.insight-module:nth-child(2) { border-color:var(--info-border-cyan); background:var(--info-grad-cyan); }
.insight-module:nth-child(3) { border-color:var(--info-border-indigo); background:var(--info-grad-indigo); }
.insight-module:nth-child(4) { border-color:var(--info-border-purple); background:var(--info-grad-purple); }
.detail-entry-notice { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:var(--space-2,8px); padding:var(--space-3,12px) var(--space-4,16px); border:1px solid var(--color-primary-border); border-radius:var(--radius-md); background:var(--color-primary-subtle); color:var(--color-text-secondary); }
.generation-section { scroll-margin-block-start:var(--space-4,16px); }
.generation-section:focus-visible { outline:2px solid var(--color-primary); outline-offset:2px; }
.channel-header-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; align-items:center; gap:var(--space-2,8px) var(--space-3,12px); min-width:0; }
.channel-header-actions > .btn { flex:none; white-space:nowrap; }
@container (max-width:719px) {
  .channel-header-actions { width:100%; }
}
</style>
