import type { RuleConnector } from './userProfileAttributeRules'

export type BehaviorAction =
  | 'pageView' | 'productDetailView' | 'addToCart' | 'orderCount' | 'orderAmount'
  | 'customerService' | 'pointsExchange' | 'couponClaim' | 'search' | 'outboundCall'
  | 'login' | 'leadForm' | 'lexiangConsult'

export type BehaviorDateMode = 'point' | 'range' | 'last7Days' | 'last30Days' | 'lastYear' | 'allTime' | 'pastDays'
export type BehaviorDimension = 'url' | 'productGroup' | 'fa' | 'productCode' | 'serviceQueue' | 'couponId' | 'couponName' | 'activityName' | 'searchKeyword' | 'formName' | ''
export type BehaviorDimensionOperator = 'equals' | 'notEquals'
export type BehaviorMetricOperator = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'between'
export type BehaviorMetric = 'count' | 'amount' | 'duration'

export interface BehaviorRule {
  id: string
  connector: RuleConnector
  dateMode: BehaviorDateMode
  dateValue: string
  dateEnd: string
  action: BehaviorAction
  dimension: BehaviorDimension
  dimensionOperator: BehaviorDimensionOperator
  dimensionValue: string
  metricOperator: BehaviorMetricOperator
  metricValue: number
  metricValueEnd: number | null
  legacyTarget?: string
}

export interface BehaviorDimensionDefinition {
  field: Exclude<BehaviorDimension, ''>
  label: string
  valueType: 'text' | 'enum'
  placeholder?: string
  options?: string[]
}

export interface BehaviorDefinition {
  action: BehaviorAction
  label: string
  dimensions: BehaviorDimensionDefinition[]
  metric: BehaviorMetric
  metricLabel: string
  metricUnit: string
}

export const BEHAVIOR_DATE_MODE_OPTIONS: Array<{ value: BehaviorDateMode; label: string }> = [
  { value: 'point', label: '时间点' },
  { value: 'range', label: '日期区间' },
  { value: 'last7Days', label: '最近 7 天' },
  { value: 'last30Days', label: '最近 30 天' },
  { value: 'lastYear', label: '最近一年' },
  { value: 'allTime', label: '上线至今' },
  { value: 'pastDays', label: '过去 X 天' }
]

export const BEHAVIOR_METRIC_OPERATOR_OPTIONS: Array<{ value: BehaviorMetricOperator; label: string }> = [
  { value: 'eq', label: '=' }, { value: 'neq', label: '≠' }, { value: 'gt', label: '>' },
  { value: 'gte', label: '≥' }, { value: 'lt', label: '<' }, { value: 'lte', label: '≤' },
  { value: 'between', label: '区间' }
]

const productDimensions: BehaviorDimensionDefinition[] = [
  { field: 'productGroup', label: '产品组', valueType: 'enum', options: ['ThinkPad 产品组', 'ThinkBook 产品组', 'ThinkCentre 产品组'] },
  { field: 'fa', label: 'FA', valueType: 'enum', options: ['笔记本 FA', '台式机 FA', '工作站 FA'] },
  { field: 'productCode', label: '商品 Code', valueType: 'text', placeholder: '请输入商品 Code' }
]

export const BEHAVIOR_DEFINITIONS: BehaviorDefinition[] = [
  { action: 'pageView', label: '页面浏览', dimensions: [{ field: 'url', label: 'URL', valueType: 'text', placeholder: '请输入 URL' }], metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'productDetailView', label: '商详浏览', dimensions: productDimensions, metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'addToCart', label: '加购', dimensions: productDimensions, metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'orderCount', label: '下单次数', dimensions: productDimensions, metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'orderAmount', label: '累计下单金额', dimensions: [], metric: 'amount', metricLabel: '总金额', metricUnit: '元' },
  { action: 'customerService', label: '咨询客服', dimensions: [{ field: 'serviceQueue', label: '队列', valueType: 'enum', options: ['企业购售前队列', '订单服务队列', '售后支持队列'] }], metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'pointsExchange', label: '积分兑换', dimensions: [], metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'couponClaim', label: '优惠券领取', dimensions: [
    { field: 'couponId', label: '优惠券 ID', valueType: 'text', placeholder: '请输入优惠券 ID' },
    { field: 'couponName', label: '优惠券名称', valueType: 'text', placeholder: '请输入优惠券名称' },
    { field: 'activityName', label: '活动名称', valueType: 'text', placeholder: '请输入活动名称' }
  ], metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'search', label: '搜索', dimensions: [{ field: 'searchKeyword', label: '搜索关键词', valueType: 'text', placeholder: '请输入搜索词' }], metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'outboundCall', label: '外呼', dimensions: [], metric: 'duration', metricLabel: '总时长（S）', metricUnit: '秒' },
  { action: 'login', label: '登录', dimensions: [], metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'leadForm', label: '留资', dimensions: [{ field: 'formName', label: '表单', valueType: 'text', placeholder: '请输入表单名称' }], metric: 'count', metricLabel: '总次数', metricUnit: '次' },
  { action: 'lexiangConsult', label: '咨询乐享', dimensions: [], metric: 'count', metricLabel: '总次数', metricUnit: '次' }
]

const definitionMap = new Map(BEHAVIOR_DEFINITIONS.map(item => [item.action, item]))
const dateModes = new Set<BehaviorDateMode>(BEHAVIOR_DATE_MODE_OPTIONS.map(item => item.value))
const metricOperators = new Set<BehaviorMetricOperator>(BEHAVIOR_METRIC_OPERATOR_OPTIONS.map(item => item.value))

export function getBehaviorDefinition(action: BehaviorAction) {
  return definitionMap.get(action) || BEHAVIOR_DEFINITIONS[0]
}

export function getBehaviorDimensionDefinition(action: BehaviorAction, field: BehaviorDimension) {
  return getBehaviorDefinition(action).dimensions.find(item => item.field === field) || null
}

const ruleId = () => `behavior-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

export function createDefaultBehaviorRule(action: BehaviorAction = 'pageView'): BehaviorRule {
  const definition = getBehaviorDefinition(action)
  const firstDimension = definition.dimensions[0]
  const initialDimensionValue = firstDimension?.field === 'url' ? '/product/thinkpad' : firstDimension?.options?.[0] || ''
  return {
    id: ruleId(), connector: 'and', dateMode: 'range', dateValue: '2026-01-01', dateEnd: '2026-12-31',
    action, dimension: definition.dimensions[0]?.field || '', dimensionOperator: 'equals',
    dimensionValue: initialDimensionValue, metricOperator: 'gte', metricValue: 2, metricValueEnd: null
  }
}

export function normalizeBehaviorRule(input: unknown): BehaviorRule | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  if ('dateStart' in raw || typeof raw.action === 'string' && /[\u4e00-\u9fff]/.test(raw.action)) {
    if (raw.action !== '页面浏览') return null
    const legacyKeyword = String(raw.keyword || '')
    const legacyValue = raw.target === '产品详情页' && legacyKeyword && !legacyKeyword.startsWith('/')
      ? `/product/${legacyKeyword.toLowerCase().replace(/\s+/g, '-')}`
      : legacyKeyword
    return {
      ...createDefaultBehaviorRule('pageView'), id: String(raw.id || ruleId()), connector: raw.connector === 'or' ? 'or' : 'and',
      dateMode: raw.dateStart || raw.dateEnd ? 'range' : 'allTime', dateValue: String(raw.dateStart || ''), dateEnd: String(raw.dateEnd || ''),
      dimension: legacyKeyword ? 'url' : '', dimensionValue: legacyValue,
      ...(legacyKeyword ? {} : { legacyTarget: String(raw.target || '') }),
      metricOperator: raw.comparator === 'eq' ? 'eq' : raw.comparator === 'lte' ? 'lte' : 'gte',
      metricValue: Number(raw.count || 2)
    }
  }
  const action = raw.action as BehaviorAction
  if (!definitionMap.has(action)) return null
  const base = createDefaultBehaviorRule(action)
  const definition = getBehaviorDefinition(action)
  const dimension = definition.dimensions.some(item => item.field === raw.dimension) ? raw.dimension as BehaviorDimension : base.dimension
  return {
    ...base,
    id: String(raw.id || base.id),
    connector: raw.connector === 'or' ? 'or' : 'and',
    dateMode: dateModes.has(raw.dateMode as BehaviorDateMode) ? raw.dateMode as BehaviorDateMode : base.dateMode,
    dateValue: String(raw.dateValue ?? base.dateValue),
    dateEnd: String(raw.dateEnd ?? base.dateEnd),
    dimension,
    dimensionOperator: raw.dimensionOperator === 'notEquals' ? 'notEquals' : 'equals',
    dimensionValue: String(raw.dimensionValue ?? base.dimensionValue),
    metricOperator: metricOperators.has(raw.metricOperator as BehaviorMetricOperator) ? raw.metricOperator as BehaviorMetricOperator : base.metricOperator,
    metricValue: Number(raw.metricValue ?? base.metricValue),
    metricValueEnd: raw.metricValueEnd === null || raw.metricValueEnd === undefined || raw.metricValueEnd === '' ? null : Number(raw.metricValueEnd),
    ...(typeof raw.legacyTarget === 'string' ? { legacyTarget: raw.legacyTarget } : {})
  }
}
