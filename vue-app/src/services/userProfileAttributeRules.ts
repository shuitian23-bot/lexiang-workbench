export type RuleConnector = 'and' | 'or'

export type AttributeField =
  | 'registeredAt' | 'upgradedAt' | 'enterpriseScale' | 'industryAttribute' | 'region'
  | 'socialSecurityCount' | 'channel' | 'memberGroup' | 'salesItcode' | 'boundSalesAt'
  | 'outbound' | 'reachStatus' | 'keyContactRole' | 'contactAccurate' | 'lastVisitedAt'
  | 'memberLevel' | 'enterpriseTier' | 'enterpriseNature' | 'gender' | 'caBudget'
  | 'age' | 'score' | 'litigationStatus'

export type AttributeOperator = 'equals' | 'notEquals' | 'notEmpty' | 'empty' | 'gt' | 'gte' | 'lt' | 'lte' | 'between'
export type AttributeValueMode = 'point' | 'range' | 'last7Days' | 'last30Days' | 'lastYear' | 'allTime' | 'pastDays' | 'single'
export type AttributeValueType = 'date' | 'enum' | 'text' | 'integer'

export interface AttributeRule {
  id: string
  field: AttributeField
  operator: AttributeOperator
  value: string
  valueEnd: string
  valueMode: AttributeValueMode
  connector: RuleConnector
}

export interface AttributeFieldDefinition {
  field: AttributeField
  label: string
  valueType: AttributeValueType
  operators: AttributeOperator[]
  options?: string[]
}

const VALUE_OPERATORS: AttributeOperator[] = ['equals', 'notEquals', 'notEmpty', 'empty']
const PRESENCE_OPERATORS: AttributeOperator[] = ['equals', 'notEmpty', 'empty']
const INTEGER_OPERATORS: AttributeOperator[] = ['equals', 'notEquals', 'gt', 'gte', 'lt', 'lte', 'between']

export const ATTRIBUTE_OPERATOR_LABELS: Record<AttributeOperator, string> = {
  equals: '=',
  notEquals: '≠',
  notEmpty: '有值',
  empty: '没值',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  between: '区间'
}

export const ATTRIBUTE_DATE_MODE_OPTIONS: Array<{ value: AttributeValueMode; label: string }> = [
  { value: 'point', label: '时间点' },
  { value: 'range', label: '日期区间' },
  { value: 'last7Days', label: '最近 7 天' },
  { value: 'last30Days', label: '最近 30 天' },
  { value: 'lastYear', label: '最近一年' },
  { value: 'allTime', label: '上线至今' },
  { value: 'pastDays', label: '过去 X 天' }
]

export const ATTRIBUTE_FIELD_DEFINITIONS: AttributeFieldDefinition[] = [
  { field: 'registeredAt', label: '注册时间', valueType: 'date', operators: [...VALUE_OPERATORS] },
  { field: 'upgradedAt', label: '升级企业时间', valueType: 'date', operators: [...VALUE_OPERATORS] },
  { field: 'enterpriseScale', label: '企业规模', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['B3', 'B4', 'B5'] },
  { field: 'industryAttribute', label: '行业属性', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['制造业', '服务业', '零售业', '餐饮业', '其他'] },
  { field: 'region', label: '企业所属地域', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['北京市', '上海市', '江苏省', '浙江省', '湖北省', '四川省', '广东省', '陕西省'] },
  { field: 'socialSecurityCount', label: '社保人数', valueType: 'integer', operators: [...INTEGER_OPERATORS] },
  { field: 'channel', label: '注册来源', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['展会', '企业购', 'LeAi', '官网注册', '销售邀请', '活动注册'] },
  { field: 'memberGroup', label: '会员组', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['企业采购组', '渠道会员组', '个人会员组'] },
  { field: 'salesItcode', label: '绑定销售', valueType: 'text', operators: [...VALUE_OPERATORS] },
  { field: 'boundSalesAt', label: '绑定销售时间', valueType: 'date', operators: [...VALUE_OPERATORS] },
  { field: 'outbound', label: '外呼情况', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['已呼', '未呼'] },
  { field: 'reachStatus', label: '触达情况', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['已触达', '未触达'] },
  { field: 'keyContactRole', label: '企业关键人', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['关键人', '非关键人'] },
  { field: 'contactAccurate', label: '联系人准确', valueType: 'enum', operators: [...VALUE_OPERATORS], options: ['准确', '不准确'] },
  { field: 'lastVisitedAt', label: '最近访问时间', valueType: 'date', operators: [...PRESENCE_OPERATORS] },
  { field: 'memberLevel', label: '企业等级', valueType: 'enum', operators: [...PRESENCE_OPERATORS], options: ['黄金会员', '白银会员', '钻石会员'] },
  { field: 'enterpriseTier', label: '企业分层等级', valueType: 'enum', operators: [...PRESENCE_OPERATORS], options: ['重要价值用户', '重要保持用户', '重要发展用户', '一般价值用户'] },
  { field: 'enterpriseNature', label: '企业属性', valueType: 'enum', operators: [...PRESENCE_OPERATORS], options: ['国企', '民企', '外企', '事业单位', '初创公司', '专精特新'] },
  { field: 'gender', label: '性别', valueType: 'enum', operators: [...PRESENCE_OPERATORS], options: ['男', '女'] },
  { field: 'caBudget', label: '商机登记采购预算（CA）', valueType: 'integer', operators: [...INTEGER_OPERATORS] },
  { field: 'age', label: '年龄', valueType: 'integer', operators: [...INTEGER_OPERATORS] },
  { field: 'score', label: '企业打分', valueType: 'integer', operators: [...INTEGER_OPERATORS] },
  { field: 'litigationStatus', label: '企业诉讼', valueType: 'enum', operators: ['equals', 'notEquals'], options: ['有诉讼', '无诉讼'] }
]

const ATTRIBUTE_FIELD_MAP = new Map(ATTRIBUTE_FIELD_DEFINITIONS.map(item => [item.field, item]))
const ATTRIBUTE_VALUE_MODES = new Set<AttributeValueMode>(['point', 'range', 'last7Days', 'last30Days', 'lastYear', 'allTime', 'pastDays', 'single'])
const LEGACY_INDUSTRY_VALUES: Record<string, string> = {
  智能制造: '制造业',
  能源: '制造业',
  医疗: '制造业',
  金融: '服务业',
  通信: '服务业',
  教育: '服务业',
  软件服务: '服务业',
  其他: '其他'
}

export function getAttributeDefinition(field: AttributeField) {
  return ATTRIBUTE_FIELD_MAP.get(field) || ATTRIBUTE_FIELD_DEFINITIONS[0]
}

export function createDefaultAttributeRule(id = `attribute-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`): AttributeRule {
  return {
    id,
    field: 'registeredAt',
    operator: 'equals',
    value: '2026-01-01',
    valueEnd: '',
    valueMode: 'point',
    connector: 'and'
  }
}

export function defaultAttributeValue(field: AttributeField) {
  const definition = getAttributeDefinition(field)
  if (definition.valueType === 'date') return '2026-01-01'
  if (definition.valueType === 'integer') return '2'
  return definition.options?.[0] || ''
}

function offsetDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function materializeAttributeDateRule(rule: AttributeRule, today: string): AttributeRule {
  if (!['last7Days', 'last30Days', 'lastYear', 'allTime', 'pastDays'].includes(rule.valueMode)) return rule

  let start = ''
  if (rule.valueMode === 'last7Days') start = offsetDate(today, -6)
  if (rule.valueMode === 'last30Days') start = offsetDate(today, -29)
  if (rule.valueMode === 'lastYear') start = offsetDate(today, -364)
  if (rule.valueMode === 'pastDays') {
    const days = Number(rule.value)
    start = offsetDate(today, -(Number.isInteger(days) && days > 0 ? days : 7) + 1)
  }

  return { ...rule, valueMode: 'range', value: start, valueEnd: today }
}

export function normalizeAttributeRule(input: unknown): AttributeRule | null {
  if (!input || typeof input !== 'object') return null
  const source = input as Record<string, unknown>
  const sourceField = String(source.field || '')
  const field = (sourceField === 'industry' ? 'industryAttribute' : sourceField) as AttributeField
  const definition = ATTRIBUTE_FIELD_MAP.get(field)
  if (!definition) return null

  const legacyOperator = String(source.operator || '')
  let operator = (legacyOperator === 'contains' ? 'equals' : legacyOperator) as AttributeOperator
  let valueMode = ATTRIBUTE_VALUE_MODES.has(source.valueMode as AttributeValueMode)
    ? source.valueMode as AttributeValueMode
    : definition.valueType === 'date' ? 'point' : 'single'
  let value = String(source.value ?? '')
  let valueEnd = String(source.valueEnd ?? '')

  if (definition.valueType === 'date' && (legacyOperator === 'gte' || legacyOperator === 'lte')) {
    operator = 'equals'
    valueMode = 'range'
    if (legacyOperator === 'lte') {
      valueEnd = value
      value = ''
    }
  } else if (!definition.operators.includes(operator)) {
    operator = definition.operators[0]
  }

  if (field === 'industryAttribute') value = LEGACY_INDUSTRY_VALUES[value] || value
  if (operator === 'empty' || operator === 'notEmpty') {
    value = ''
    valueEnd = ''
  }

  return {
    id: String(source.id || `attribute-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    field,
    operator,
    value,
    valueEnd,
    valueMode,
    connector: source.connector === 'or' ? 'or' : 'and'
  }
}
