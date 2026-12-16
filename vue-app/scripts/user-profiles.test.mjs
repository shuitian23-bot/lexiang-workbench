import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const serviceUrl = new URL('../src/services/userProfiles.ts', import.meta.url)
const attributeRulesUrl = new URL('../src/services/userProfileAttributeRules.ts', import.meta.url)
const behaviorRulesUrl = new URL('../src/services/userProfileBehaviorRules.ts', import.meta.url)
const detailServiceUrl = new URL('../src/services/userProfileDetails.ts', import.meta.url)
const read = path => readFile(new URL(path, import.meta.url), 'utf8')
let serviceModule
let behaviorRulesModule
const behaviorRules = async () => {
  if (!behaviorRulesModule) {
    const source = await readFile(behaviorRulesUrl, 'utf8').catch(() => 'export default {}')
    const output = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    behaviorRulesModule = import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`)
  }
  return behaviorRulesModule
}
const service = async () => {
  if (!serviceModule) {
    const [source, attributeSource, behaviorSource] = await Promise.all([
      readFile(serviceUrl, 'utf8'),
      readFile(attributeRulesUrl, 'utf8'),
      readFile(behaviorRulesUrl, 'utf8')
    ])
    const attributeOutput = ts.transpileModule(attributeSource, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const attributeUrl = `data:text/javascript;base64,${Buffer.from(attributeOutput).toString('base64')}`
    const behaviorOutput = ts.transpileModule(behaviorSource, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const behaviorUrl = `data:text/javascript;base64,${Buffer.from(behaviorOutput).toString('base64')}`
    const output = ts.transpileModule(source
      .replace("from './userProfileAttributeRules'", `from '${attributeUrl}'`)
      .replace("from './userProfileBehaviorRules'", `from '${behaviorUrl}'`), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    serviceModule = import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`)
  }
  return serviceModule
}

test('behavior filter catalog exposes every action with its required dimensions and metric', async () => {
  const { BEHAVIOR_DEFINITIONS, createDefaultBehaviorRule } = await service()
  assert.ok(Array.isArray(BEHAVIOR_DEFINITIONS), '行为规则目录应存在')
  assert.deepEqual(BEHAVIOR_DEFINITIONS.map(item => item.action), [
    'pageView', 'productDetailView', 'addToCart', 'orderCount', 'orderAmount',
    'customerService', 'pointsExchange', 'couponClaim', 'search', 'outboundCall',
    'login', 'leadForm', 'lexiangConsult'
  ])
  assert.deepEqual(BEHAVIOR_DEFINITIONS.map(item => item.metric), [
    'count', 'count', 'count', 'count', 'amount', 'count', 'count', 'count',
    'count', 'duration', 'count', 'count', 'count'
  ])
  assert.deepEqual(BEHAVIOR_DEFINITIONS.find(item => item.action === 'pageView')?.dimensions.map(item => item.field), ['url'])
  assert.deepEqual(BEHAVIOR_DEFINITIONS.find(item => item.action === 'productDetailView')?.dimensions.map(item => item.field), ['productGroup', 'fa', 'productCode'])
  assert.deepEqual(BEHAVIOR_DEFINITIONS.find(item => item.action === 'customerService')?.dimensions.map(item => item.field), ['serviceQueue'])
  assert.deepEqual(BEHAVIOR_DEFINITIONS.find(item => item.action === 'couponClaim')?.dimensions.map(item => item.field), ['couponId', 'couponName', 'activityName'])
  assert.deepEqual(BEHAVIOR_DEFINITIONS.find(item => item.action === 'search')?.dimensions.map(item => item.field), ['searchKeyword'])
  assert.deepEqual(BEHAVIOR_DEFINITIONS.find(item => item.action === 'leadForm')?.dimensions.map(item => item.field), ['formName'])
  assert.deepEqual(BEHAVIOR_DEFINITIONS.find(item => item.action === 'orderAmount')?.dimensions, [])

  const rule = createDefaultBehaviorRule()
  assert.deepEqual(
    { action: rule.action, dateMode: rule.dateMode, dimension: rule.dimension, dimensionValue: rule.dimensionValue, metricOperator: rule.metricOperator, metricValue: rule.metricValue },
    { action: 'pageView', dateMode: 'range', dimension: 'url', dimensionValue: '/product/thinkpad', metricOperator: 'gte', metricValue: 2 }
  )
})

test('behavior filters combine relative dates with action-specific business dimensions', async () => {
  const { queryUserProfiles, createDefaultProfileFilters } = await service()
  const query = rule => queryUserProfiles({
    filters: { ...createDefaultProfileFilters(), behaviorRules: [rule] },
    today: '2026-12-02'
  })
  const base = { id: 'behavior-test', connector: 'and', dateMode: 'last7Days', dateValue: '', dateEnd: '', dimensionOperator: 'equals', metricOperator: 'gte', metricValue: 2, metricValueEnd: null }

  assert.deepEqual(query({ ...base, action: 'pageView', dimension: 'url', dimensionValue: '/product/thinkpad' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ ...base, action: 'productDetailView', dimension: 'productGroup', dimensionValue: 'ThinkPad 产品组' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ ...base, action: 'productDetailView', dimension: 'fa', dimensionValue: '笔记本 FA' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ ...base, action: 'productDetailView', dimension: 'productCode', dimensionValue: 'TP-X1-CARBON' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ ...base, action: 'customerService', dimension: 'serviceQueue', dimensionValue: '企业购售前队列' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ ...base, action: 'couponClaim', dimension: 'couponId', dimensionValue: 'COUPON-100' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ ...base, action: 'search', dimension: 'searchKeyword', dimensionValue: 'ThinkPad X1' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ ...base, action: 'leadForm', dimension: 'formName', dimensionValue: '企业采购咨询' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
})

test('behavior metric filters support every comparison and inclusive integer intervals', async () => {
  const { USER_PROFILES, queryUserProfiles, createDefaultProfileFilters } = await service()
  const query = (metricOperator, metricValue, metricValueEnd = null) => queryUserProfiles({
    filters: { ...createDefaultProfileFilters(), behaviorRules: [{
      id: 'amount-test', connector: 'and', dateMode: 'allTime', dateValue: '', dateEnd: '',
      action: 'orderAmount', dimension: '', dimensionOperator: 'equals', dimensionValue: '',
      metricOperator, metricValue, metricValueEnd
    }] }, today: '2026-12-02', pageSize: USER_PROFILES.length
  }).items.map(item => item.lenovoId)

  assert.deepEqual(query('eq', 1540600), ['DEMO-LENOVO-001'])
  assert.ok(!query('neq', 1540600).includes('DEMO-LENOVO-001'))
  assert.deepEqual(query('gt', 1500000), USER_PROFILES.filter(item => item.purchaseAmount > 1500000).map(item => item.lenovoId))
  assert.deepEqual(query('gte', 1540600), USER_PROFILES.filter(item => item.purchaseAmount >= 1540600).map(item => item.lenovoId))
  assert.ok(!query('lt', 1540600).includes('DEMO-LENOVO-001'))
  assert.deepEqual(query('lte', 1540600), USER_PROFILES.filter(item => item.purchaseAmount <= 1540600).map(item => item.lenovoId))
  assert.deepEqual(query('between', 1500000, 1600000), ['DEMO-LENOVO-001'])
})

test('behavior filters reject invalid dates and numeric variables and migrate legacy rules', async () => {
  const { queryUserProfiles, createDefaultProfileFilters, normalizeBehaviorRule } = await service()
  const query = rule => queryUserProfiles({ filters: { ...createDefaultProfileFilters(), behaviorRules: [rule] }, today: '2026-12-02' })
  const base = { id: 'invalid', connector: 'and', dateMode: 'range', dateValue: '2026-11-30', dateEnd: '2026-11-01', action: 'login', dimension: '', dimensionOperator: 'equals', dimensionValue: '', metricOperator: 'gte', metricValue: 2, metricValueEnd: null }

  assert.equal(query(base).error, '用户行为开始日期不能晚于结束日期。')
  assert.equal(query({ ...base, dateMode: 'allTime', dateValue: '', dateEnd: '', metricValue: 1 }).error, '登录总次数请输入大于 1 的整数。')
  assert.equal(query({ ...base, dateMode: 'allTime', dateValue: '', dateEnd: '', metricOperator: 'between', metricValue: 5, metricValueEnd: 3 }).error, '登录总次数区间起始值不能大于结束值。')
  assert.deepEqual(normalizeBehaviorRule({ id: 'legacy', dateStart: '2026-11-01', dateEnd: '2026-12-31', action: '页面浏览', target: '产品详情页', keyword: '/product/thinkpad', comparator: 'gte', count: 3, connector: 'and' }), {
    id: 'legacy', connector: 'and', dateMode: 'range', dateValue: '2026-11-01', dateEnd: '2026-12-31',
    action: 'pageView', dimension: 'url', dimensionOperator: 'equals', dimensionValue: '/product/thinkpad',
    metricOperator: 'gte', metricValue: 3, metricValueEnd: null
  })
})

let detailServiceModule
const detailService = async () => {
  if (!detailServiceModule) {
    const [source, baseSource, attributeSource, behaviorSource] = await Promise.all([
      readFile(detailServiceUrl, 'utf8'),
      readFile(serviceUrl, 'utf8'),
      readFile(attributeRulesUrl, 'utf8'),
      readFile(behaviorRulesUrl, 'utf8')
    ])
    const attributeOutput = ts.transpileModule(attributeSource, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const attributeUrl = `data:text/javascript;base64,${Buffer.from(attributeOutput).toString('base64')}`
    const behaviorOutput = ts.transpileModule(behaviorSource, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const behaviorUrl = `data:text/javascript;base64,${Buffer.from(behaviorOutput).toString('base64')}`
    const baseOutput = ts.transpileModule(baseSource
      .replace("from './userProfileAttributeRules'", `from '${attributeUrl}'`)
      .replace("from './userProfileBehaviorRules'", `from '${behaviorUrl}'`), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    const baseUrl = `data:text/javascript;base64,${Buffer.from(baseOutput).toString('base64')}`
    const detailOutput = ts.transpileModule(source.replace("from './userProfiles'", `from '${baseUrl}'`), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    detailServiceModule = import(`data:text/javascript;base64,${Buffer.from(detailOutput).toString('base64')}`)
  }
  return detailServiceModule
}

test('every listed Lenovo ID resolves a complete customer detail contract', async () => {
  const { USER_PROFILES } = await service()
  const { getUserProfileDetail } = await detailService()

  for (const profile of USER_PROFILES) {
    const detail = getUserProfileDetail(profile.lenovoId)
    assert.equal(detail?.profile.lenovoId, profile.lenovoId)
    assert.deepEqual(Object.keys(detail?.overview || {}), ['customerScore', 'leadScore', 'orderAmount', 'enterpriseTier'])
    assert.ok(detail?.company.companyName)
    assert.equal(detail?.account.lenovoId, profile.lenovoId)
    assert.deepEqual(Object.keys(detail?.commerce || {}), ['orders', 'points', 'coupons'])
    assert.deepEqual(Object.keys(detail?.records || {}), ['outboundCalls', 'leads', 'opportunities'])
    assert.ok(detail?.behaviors.length)
    assert.ok(detail?.scoreLogs.length)
    assert.deepEqual(Object.keys(detail?.consumptionSummary || {}), ['lastPurchaseAt', 'annualFrequency', 'annualAmount', 'customerTier'])
    assert.deepEqual(Object.keys(detail?.activitySummary || {}), ['visits7Days', 'visits30Days', 'averageNextDayDuration'])
    assert.deepEqual(Object.keys(detail?.scoreLogs[0] || {}).slice(1, 4), ['ruleName', 'changeType', 'scoreValue'])
  }

  assert.equal(getUserProfileDetail('missing-lenovo-id'), null)
})

test('lead and opportunity records expose their business-specific fields', async () => {
  const { USER_PROFILES } = await service()
  const { getUserProfileDetail } = await detailService()

  for (const profile of USER_PROFILES) {
    const detail = getUserProfileDetail(profile.lenovoId)
    const lead = detail?.records.leads[0]
    const opportunity = detail?.records.opportunities[0]

    assert.deepEqual(Object.keys(lead || {}), ['oneId', 'leadId', 'leadStatus', 'isOwner', 'leadQuality', 'createdAt'])
    assert.match(String(lead?.oneId || ''), /^OID\d+$/)
    assert.match(String(lead?.leadId || ''), /^XS\d+$/)
    assert.ok(lead?.leadStatus)
    assert.ok(lead?.isOwner)
    assert.equal(lead?.leadQuality, '有效-暂无商机可经营')
    assert.ok(lead?.createdAt)

    assert.deepEqual(Object.keys(opportunity || {}), ['opportunityId', 'stage', 'isOwner', 'totalAmountWan', 'ca', 'expectedOrderAt', 'createdAt'])
    assert.match(String(opportunity?.opportunityId || ''), /^SJ\d+$/)
    assert.ok(opportunity?.stage)
    assert.ok(opportunity?.isOwner)
    assert.equal(typeof opportunity?.totalAmountWan, 'number')
    assert.equal(typeof opportunity?.ca, 'number')
    assert.ok(opportunity?.expectedOrderAt)
    assert.ok(opportunity?.createdAt)
  }
})

test('outbound call records expose sales itcode, call time and connection status', async () => {
  const { USER_PROFILES } = await service()
  const { getUserProfileDetail } = await detailService()

  USER_PROFILES.forEach((profile, index) => {
    const record = getUserProfileDetail(profile.lenovoId)?.records.outboundCalls[0]
    assert.deepEqual(Object.keys(record || {}), ['salesItcode', 'calledAt', 'connectionStatus'])
    assert.equal(record?.salesItcode, `itcode${index + 1}`)
    assert.match(String(record?.calledAt || ''), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
    assert.equal(record?.connectionStatus, profile.outbound === '已外呼' ? '已接通' : '未接通')
  })
})

test('behavior overview exposes five independent top product codes', async () => {
  const { getUserProfileDetail } = await detailService()
  const expectedCodes = ['1056602', '1056601', '1056598', '1056585', '1056590']
  const first = getUserProfileDetail('DEMO-LENOVO-001')
  const second = getUserProfileDetail('DEMO-LENOVO-002')

  assert.deepEqual(first?.behaviorSummary.topVisits, expectedCodes)
  assert.deepEqual(second?.behaviorSummary.topVisits, expectedCodes)
  assert.ok(first?.behaviorSummary.topVisits.every(code => /^\d+$/.test(code)))

  first?.behaviorSummary.topVisits.splice(0, 1, 'changed')
  assert.deepEqual(second?.behaviorSummary.topVisits, expectedCodes)
  first?.behaviorSummary.topVisits.splice(0, 1, expectedCodes[0])
})

test('manual scoring validates input, updates the customer score and appends a scoring log', async () => {
  const { applyManualScore, getUserProfileDetail } = await detailService()
  const before = getUserProfileDetail('DEMO-LENOVO-001')
  const originalScore = before?.overview.customerScore || 0

  assert.deepEqual(applyManualScore({ lenovoId: 'missing', direction: 'add', value: 2, remark: 'test' }), { ok: false, message: '未找到用户档案。' })
  assert.deepEqual(applyManualScore({ lenovoId: 'DEMO-LENOVO-001', direction: 'add', value: 0, remark: 'test' }), { ok: false, message: '请输入大于 0 的分数。' })
  assert.deepEqual(applyManualScore({ lenovoId: 'DEMO-LENOVO-001', direction: 'add', value: 2, remark: '' }), { ok: false, message: '请输入备注。' })

  const result = applyManualScore({ lenovoId: 'DEMO-LENOVO-001', direction: 'add', value: 2, remark: '人工复核加分' })
  assert.equal(result.ok, true)
  assert.equal(result.score, originalScore + 2)
  const after = getUserProfileDetail('DEMO-LENOVO-001')
  assert.equal(after?.overview.customerScore, originalScore + 2)
  assert.deepEqual(after?.scoreLogs[0]?.ruleName, '人工打分')
  assert.deepEqual(after?.scoreLogs[0]?.changeType, '加分')
  assert.deepEqual(after?.scoreLogs[0]?.scoreValue, 2)
})

test('user profile query combines base, attribute and behavior filters', async () => {
  const { queryUserProfiles } = await service()
  const result = queryUserProfiles({
    filters: {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      channel: '官网注册',
      memberGroup: '企业采购组',
      memberLevel: '钻石会员',
      boundStatus: '已绑定',
      groupLogic: 'and',
      attributeRules: [
        { id: 'a1', field: 'gender', operator: 'equals', value: '男', connector: 'and' }
      ],
      behaviorRules: [
        { id: 'b1', dateStart: '2026-11-01', dateEnd: '2026-12-31', action: '页面浏览', target: '产品详情页', keyword: 'ThinkPad', comparator: 'gte', count: 3, connector: 'and' }
      ]
    }
  })

  assert.equal(result.error, '')
  assert.deepEqual(result.items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
})

test('attribute filter catalog exposes the complete field-specific rule matrix', async () => {
  const { ATTRIBUTE_FIELD_DEFINITIONS, getAttributeDefinition, createDefaultAttributeRule } = await service()
  assert.ok(Array.isArray(ATTRIBUTE_FIELD_DEFINITIONS), '属性规则目录应由用户档案服务导出')

  const expectedFields = [
    'registeredAt', 'upgradedAt', 'enterpriseScale', 'industryAttribute', 'region',
    'socialSecurityCount', 'channel', 'memberGroup', 'salesItcode', 'boundSalesAt',
    'outbound', 'reachStatus', 'keyContactRole', 'contactAccurate', 'lastVisitedAt',
    'memberLevel', 'enterpriseTier', 'enterpriseNature', 'gender', 'caBudget',
    'age', 'score', 'litigationStatus'
  ]
  assert.deepEqual(ATTRIBUTE_FIELD_DEFINITIONS.map(item => item.field), expectedFields)

  assert.deepEqual(getAttributeDefinition('registeredAt').operators, ['equals', 'notEquals', 'notEmpty', 'empty'])
  assert.deepEqual(getAttributeDefinition('lastVisitedAt').operators, ['equals', 'notEmpty', 'empty'])
  assert.deepEqual(getAttributeDefinition('socialSecurityCount').operators, ['equals', 'notEquals', 'gt', 'gte', 'lt', 'lte', 'between'])
  assert.deepEqual(getAttributeDefinition('enterpriseTier').operators, ['equals', 'notEmpty', 'empty'])
  assert.deepEqual(getAttributeDefinition('litigationStatus').operators, ['equals', 'notEquals'])
  assert.deepEqual(getAttributeDefinition('enterpriseScale').options, ['B3', 'B4', 'B5'])
  assert.deepEqual(getAttributeDefinition('industryAttribute').options, ['制造业', '服务业', '零售业', '餐饮业', '其他'])
  assert.equal(getAttributeDefinition('salesItcode').valueType, 'text')
  assert.equal(getAttributeDefinition('caBudget').valueType, 'integer')

  const defaultRule = createDefaultAttributeRule('attribute-test')
  assert.deepEqual(defaultRule, {
    id: 'attribute-test', field: 'registeredAt', operator: 'equals', value: '2026-01-01',
    valueEnd: '', valueMode: 'point', connector: 'and'
  })
})

test('attribute date filters support points, ranges and relative periods', async () => {
  const { USER_PROFILES, DEFAULT_PROFILE_FILTERS, queryUserProfiles } = await service()
  const query = rule => queryUserProfiles({ filters: { ...DEFAULT_PROFILE_FILTERS, attributeRules: [rule] }, today: '2026-12-02', pageSize: USER_PROFILES.length })

  assert.deepEqual(query({ id: 'd1', field: 'registeredAt', operator: 'equals', valueMode: 'point', value: '2026-01-05', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ id: 'd2', field: 'registeredAt', operator: 'equals', valueMode: 'range', value: '2026-01-01', valueEnd: '2026-03-31', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001', 'DEMO-LENOVO-002', 'DEMO-LENOVO-003', 'DEMO-LENOVO-009', 'DEMO-LENOVO-010', 'DEMO-LENOVO-011', 'DEMO-LENOVO-012'])
  assert.deepEqual(query({ id: 'd3', field: 'lastVisitedAt', operator: 'equals', valueMode: 'last7Days', value: '', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001', 'DEMO-LENOVO-002', 'DEMO-LENOVO-003', 'DEMO-LENOVO-004', 'DEMO-LENOVO-005', 'DEMO-LENOVO-007', 'DEMO-LENOVO-008', 'DEMO-LENOVO-010', 'DEMO-LENOVO-012', 'DEMO-LENOVO-014', 'DEMO-LENOVO-015', 'DEMO-LENOVO-018'])
  assert.deepEqual(query({ id: 'd4', field: 'registeredAt', operator: 'notEquals', valueMode: 'range', value: '2026-01-01', valueEnd: '2026-03-31', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-004', 'DEMO-LENOVO-005', 'DEMO-LENOVO-006', 'DEMO-LENOVO-007', 'DEMO-LENOVO-008', 'DEMO-LENOVO-013', 'DEMO-LENOVO-014', 'DEMO-LENOVO-015', 'DEMO-LENOVO-016', 'DEMO-LENOVO-017', 'DEMO-LENOVO-018', 'DEMO-LENOVO-019', 'DEMO-LENOVO-020'])
  assert.deepEqual(query({ id: 'd5', field: 'registeredAt', operator: 'equals', valueMode: 'pastDays', value: '240', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-004', 'DEMO-LENOVO-005', 'DEMO-LENOVO-006', 'DEMO-LENOVO-007', 'DEMO-LENOVO-008', 'DEMO-LENOVO-014', 'DEMO-LENOVO-015', 'DEMO-LENOVO-016', 'DEMO-LENOVO-017', 'DEMO-LENOVO-018', 'DEMO-LENOVO-019', 'DEMO-LENOVO-020'])
})

test('legacy relative attribute dates materialize into visible concrete ranges', async () => {
  const { materializeAttributeDateRule } = await service()
  assert.equal(typeof materializeAttributeDateRule, 'function')
  const base = { id: 'legacy-date', field: 'registeredAt', operator: 'equals', value: '', valueEnd: '', connector: 'and' }

  assert.deepEqual(materializeAttributeDateRule({ ...base, valueMode: 'last7Days' }, '2026-12-02'), {
    ...base, valueMode: 'range', value: '2026-11-26', valueEnd: '2026-12-02'
  })
  assert.deepEqual(materializeAttributeDateRule({ ...base, valueMode: 'pastDays', value: '5' }, '2026-12-02'), {
    ...base, valueMode: 'range', value: '2026-11-28', valueEnd: '2026-12-02'
  })
  assert.deepEqual(materializeAttributeDateRule({ ...base, valueMode: 'allTime' }, '2026-12-02'), {
    ...base, valueMode: 'range', value: '', valueEnd: '2026-12-02'
  })
})

test('attribute enum, text and presence filters use the requested profile fields', async () => {
  const { USER_PROFILES, DEFAULT_PROFILE_FILTERS, queryUserProfiles } = await service()
  const query = rule => queryUserProfiles({ filters: { ...DEFAULT_PROFILE_FILTERS, attributeRules: [rule] }, pageSize: USER_PROFILES.length })

  assert.deepEqual(query({ id: 'e1', field: 'enterpriseScale', operator: 'equals', valueMode: 'single', value: 'B4', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001', 'DEMO-LENOVO-004', 'DEMO-LENOVO-005', 'DEMO-LENOVO-013', 'DEMO-LENOVO-014', 'DEMO-LENOVO-015', 'DEMO-LENOVO-018', 'DEMO-LENOVO-019'])
  assert.deepEqual(query({ id: 'e2', field: 'salesItcode', operator: 'equals', valueMode: 'single', value: 'demo-s01', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001'])
  assert.deepEqual(query({ id: 'e3', field: 'boundSalesAt', operator: 'empty', valueMode: 'point', value: '', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-003', 'DEMO-LENOVO-006', 'DEMO-LENOVO-010', 'DEMO-LENOVO-012', 'DEMO-LENOVO-016', 'DEMO-LENOVO-019'])
  assert.deepEqual(query({ id: 'e4', field: 'litigationStatus', operator: 'notEquals', valueMode: 'single', value: '有诉讼', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-001', 'DEMO-LENOVO-003', 'DEMO-LENOVO-004', 'DEMO-LENOVO-005', 'DEMO-LENOVO-006', 'DEMO-LENOVO-008', 'DEMO-LENOVO-009', 'DEMO-LENOVO-010', 'DEMO-LENOVO-012', 'DEMO-LENOVO-013', 'DEMO-LENOVO-014', 'DEMO-LENOVO-016', 'DEMO-LENOVO-018', 'DEMO-LENOVO-019', 'DEMO-LENOVO-020'])
})

test('attribute integer filters support comparisons and inclusive intervals', async () => {
  const { DEFAULT_PROFILE_FILTERS, queryUserProfiles } = await service()
  const query = rule => queryUserProfiles({ filters: { ...DEFAULT_PROFILE_FILTERS, attributeRules: [rule] } })

  assert.deepEqual(query({ id: 'n1', field: 'socialSecurityCount', operator: 'gt', valueMode: 'single', value: '500', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-002', 'DEMO-LENOVO-005', 'DEMO-LENOVO-007', 'DEMO-LENOVO-009', 'DEMO-LENOVO-011', 'DEMO-LENOVO-014', 'DEMO-LENOVO-017', 'DEMO-LENOVO-020'])
  assert.deepEqual(query({ id: 'n2', field: 'age', operator: 'lte', valueMode: 'single', value: '30', valueEnd: '', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-003', 'DEMO-LENOVO-006', 'DEMO-LENOVO-008', 'DEMO-LENOVO-012', 'DEMO-LENOVO-016'])
  assert.deepEqual(query({ id: 'n3', field: 'score', operator: 'between', valueMode: 'single', value: '80', valueEnd: '90', connector: 'and' }).items.map(item => item.lenovoId), ['DEMO-LENOVO-002', 'DEMO-LENOVO-004', 'DEMO-LENOVO-005', 'DEMO-LENOVO-012', 'DEMO-LENOVO-015', 'DEMO-LENOVO-018', 'DEMO-LENOVO-020'])
})

test('attribute filters reject invalid integer and reversed range values', async () => {
  const { DEFAULT_PROFILE_FILTERS, queryUserProfiles } = await service()
  const query = rule => queryUserProfiles({ filters: { ...DEFAULT_PROFILE_FILTERS, attributeRules: [rule] } })

  assert.equal(query({ id: 'x1', field: 'age', operator: 'equals', valueMode: 'single', value: '1', valueEnd: '', connector: 'and' }).error, '年龄请输入大于 1 的整数。')
  assert.equal(query({ id: 'x2', field: 'score', operator: 'between', valueMode: 'single', value: '90', valueEnd: '80', connector: 'and' }).error, '企业打分区间起始值不能大于结束值。')
  assert.equal(query({ id: 'x3', field: 'registeredAt', operator: 'equals', valueMode: 'range', value: '2026-03-31', valueEnd: '2026-01-01', connector: 'and' }).error, '注册时间开始日期不能晚于结束日期。')
})

test('user profile query supports OR groups, empty rules and pagination', async () => {
  const { DEFAULT_PROFILE_FILTERS, queryUserProfiles } = await service()
  assert.equal(queryUserProfiles({ filters: DEFAULT_PROFILE_FILTERS }).total, 20)

  const result = queryUserProfiles({
    page: 2,
    pageSize: 2,
    filters: {
      ...DEFAULT_PROFILE_FILTERS,
      groupLogic: 'or',
      attributeRules: [{ id: 'a1', field: 'gender', operator: 'equals', value: '女', connector: 'and' }],
      behaviorRules: [{ id: 'b1', dateStart: '', dateEnd: '', action: '页面浏览', target: '解决方案页', keyword: '', comparator: 'gte', count: 2, connector: 'and' }]
    }
  })

  assert.equal(result.error, '')
  assert.ok(result.total >= 3)
  assert.equal(result.page, 2)
  assert.equal(result.items.length, 2)
})

test('user profile query rejects reversed date ranges', async () => {
  const { DEFAULT_PROFILE_FILTERS, queryUserProfiles } = await service()
  const baseError = queryUserProfiles({ filters: { ...DEFAULT_PROFILE_FILTERS, startDate: '2026-12-31', endDate: '2026-01-01' } })
  assert.equal(baseError.error, '开始日期不能晚于结束日期。')

  const behaviorError = queryUserProfiles({
    filters: {
      ...DEFAULT_PROFILE_FILTERS,
      behaviorRules: [{ id: 'b1', dateStart: '2026-12-31', dateEnd: '2026-12-01', action: '页面浏览', target: '产品详情页', keyword: '', comparator: 'gte', count: 1, connector: 'and' }]
    }
  })
  assert.equal(behaviorError.error, '用户行为开始日期不能晚于结束日期。')
})

test('user profile summary and CSV use filtered rows', async () => {
  const { USER_PROFILES, summarizeUserProfiles, serializeUserProfilesCsv } = await service()
  const summary = summarizeUserProfiles(USER_PROFILES)
  assert.deepEqual(summary, {
    total: 20,
    enterpriseMembers: 11,
    boundMembers: 14,
    keyContacts: 11
  })

  const csv = serializeUserProfilesCsv(USER_PROFILES.slice(0, 1))
  assert.match(csv, /^Lenovo ID,账号,会员等级,所属企业/)
  assert.match(csv, /DEMO-LENOVO-001/)
  assert.equal(csv.split('\n').length, 2)
})

test('custom overview storage tolerates invalid content and persists valid items', async () => {
  const { loadCustomOverviews, saveCustomOverviews } = await service()
  const values = new Map([['leaibot.userProfiles.customOverviews', '{broken']])
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  }

  assert.deepEqual(loadCustomOverviews(storage), [])
  const item = { id: 'overview-1', name: '高意向企业会员', filters: { memberGroup: '企业采购组' }, createdAt: '2026-12-01T10:00:00.000Z' }
  saveCustomOverviews(storage, [item])
  assert.deepEqual(loadCustomOverviews(storage), [item])

  values.set('leaibot.userProfiles.customOverviews', JSON.stringify({ not: 'an array' }))
  assert.deepEqual(loadCustomOverviews(storage), [])
})

test('stored custom overviews migrate legacy behavior rules without expanding other filters', async () => {
  const { loadCustomOverviews } = await service()
  const stored = [{
    id: 'legacy-behavior', name: '旧行为概览', createdAt: '2026-11-01T00:00:00.000Z',
    filters: {
      memberGroup: '企业采购组',
      behaviorRules: [{ id: 'old-behavior', dateStart: '', dateEnd: '', action: '页面浏览', target: '解决方案页', keyword: '', comparator: 'gte', count: 2, connector: 'and' }]
    }
  }]
  const storage = { getItem: () => JSON.stringify(stored), setItem: () => {} }
  const [overview] = loadCustomOverviews(storage)

  assert.deepEqual(Object.keys(overview.filters).sort(), ['behaviorRules', 'memberGroup'])
  assert.deepEqual(overview.filters.behaviorRules?.[0], {
    id: 'old-behavior', connector: 'and', dateMode: 'allTime', dateValue: '', dateEnd: '', action: 'pageView',
    dimension: '', dimensionOperator: 'equals', dimensionValue: '', metricOperator: 'gte', metricValue: 2,
    metricValueEnd: null, legacyTarget: '解决方案页'
  })
})

test('legacy attribute rules normalize into the new matrix and unknown rules are ignored', async () => {
  const { normalizeAttributeRule } = await service()
  assert.equal(typeof normalizeAttributeRule, 'function')
  assert.deepEqual(normalizeAttributeRule({ id: 'old-date', field: 'registeredAt', operator: 'gte', value: '2026-07-01', connector: 'and' }), {
    id: 'old-date', field: 'registeredAt', operator: 'equals', value: '2026-07-01', valueEnd: '', valueMode: 'range', connector: 'and'
  })
  assert.deepEqual(normalizeAttributeRule({ id: 'old-industry', field: 'industry', operator: 'contains', value: '智能制造', connector: 'or' }), {
    id: 'old-industry', field: 'industryAttribute', operator: 'equals', value: '制造业', valueEnd: '', valueMode: 'single', connector: 'or'
  })
  assert.equal(normalizeAttributeRule({ id: 'unknown', field: 'missing', operator: 'equals', value: 'x', connector: 'and' }), null)
})

test('queries and stored custom overviews safely migrate legacy attribute rules', async () => {
  const { DEFAULT_PROFILE_FILTERS, loadCustomOverviews, queryUserProfiles } = await service()
  const query = queryUserProfiles({
    filters: {
      ...DEFAULT_PROFILE_FILTERS,
      attributeRules: [{ id: 'old-date', field: 'registeredAt', operator: 'gte', value: '2026-07-01', connector: 'and' }]
    }
  })
  assert.equal(query.error, '')
  assert.deepEqual(query.items.map(item => item.lenovoId), ['DEMO-LENOVO-007', 'DEMO-LENOVO-008', 'DEMO-LENOVO-017', 'DEMO-LENOVO-018', 'DEMO-LENOVO-019', 'DEMO-LENOVO-020'])

  const stored = [{
    id: 'legacy-overview', name: '旧版概览', createdAt: '2026-11-01T00:00:00.000Z',
    filters: {
      attributeRules: [
        { id: 'old-date', field: 'registeredAt', operator: 'gte', value: '2026-07-01', connector: 'and' },
        { id: 'old-industry', field: 'industry', operator: 'contains', value: '智能制造', connector: 'or' },
        { id: 'unknown', field: 'missing', operator: 'equals', value: 'x', connector: 'and' }
      ]
    }
  }]
  const storage = { getItem: () => JSON.stringify(stored), setItem: () => undefined }
  const [overview] = loadCustomOverviews(storage)
  assert.equal(overview.filters.attributeRules.length, 2)
  assert.equal(overview.filters.attributeRules[0].valueMode, 'range')
  assert.equal(overview.filters.attributeRules[1].field, 'industryAttribute')
})

test('enterprise customer management exposes user dashboard before user profiles', async () => {
  const appStore = await read('../src/stores/app.ts')
  const leadBlock = appStore.match(/\n  lead:\s*\{[\s\S]*?\n  \}/)?.[0] || ''

  assert.match(leadBlock, /label: '企业客户管理'/)
  assert.match(leadBlock, /'lead\.userDashboard': \{ label: '用户看板', path: '\/lead\/user-dashboard' \}/)
  assert.match(leadBlock, /'lead\.userProfiles': \{ label: '用户档案', path: '\/lead\/user-profiles' \}/)
  assert.ok(leadBlock.indexOf("'lead.userDashboard'") < leadBlock.indexOf("'lead.userProfiles'"))
  assert.deepEqual([...leadBlock.matchAll(/'lead\.([^']+)':/g)].map(match => match[1]), [
    'dashboard', 'pool', 'governmentPool', 'score', 'userDashboard', 'userProfiles'
  ])
})

test('user profile route and design registration use the T2 content contract', async () => {
  const router = await read('../src/router/index.ts')
  const extensions = JSON.parse(await read('../design-page-extensions.json'))
  const page = extensions.pages.find(item => item.pageId === 'lead.userProfiles')

  assert.match(router, /UserProfiles\s*=\s*\(\) => import\('@\/views\/lead\/UserProfilesView\.vue'\)/)
  assert.match(router, /path: 'lead\/user-profiles',[\s\S]{0,180}component: UserProfiles,[\s\S]{0,100}pageId: 'lead\.userProfiles',[\s\S]{0,80}group: 'lead'/)
  assert.deepEqual(page, {
    pageId: 'lead.userProfiles',
    label: '用户档案',
    route: '/lead/user-profiles',
    pageType: 'T2',
    components: ['C1', 'C2', 'C3', 'C8', 'C9'],
    implementation: 'O1',
    visualStatus: 'VA-0',
    remainingStates: ['使用本地演示会员数据与自定义概览，未接入真实客户服务', '真实批量业务操作与权限审批未接入']
  })
  assert.match(router, /path: 'lead\/user-profiles', component: UserProfiles, meta: \{[^}]*requiresLeadMenu: true/)
  assert.match(router, /to\.meta\.requiresLeadMenu && !appStore\.visibleMenus\.includes\('lead'\)/)
})

test('Lenovo ID is the only row entry to the registered profile detail route', async () => {
  const [router, view, appStore, sidebar, extensionsText] = await Promise.all([
    read('../src/router/index.ts'),
    read('../src/views/lead/UserProfilesView.vue'),
    read('../src/stores/app.ts'),
    read('../src/components/shell/sidebar/WorkbenchSidebar.vue'),
    read('../design-page-extensions.json')
  ])
  const extensions = JSON.parse(extensionsText)

  assert.match(router, /UserProfileDetail\s*=\s*\(\) => import\('@\/views\/lead\/UserProfileDetailView\.vue'\)/)
  assert.match(router, /path: 'lead\/user-profile-detail',[\s\S]{0,180}component: UserProfileDetail,[\s\S]{0,100}pageId: 'lead\.userProfileDetail',[\s\S]{0,100}parentPageId: 'lead\.userProfiles',[\s\S]{0,80}group: 'lead'/)
  assert.ok(extensions.pages.some(page => page.pageId === 'lead.userProfileDetail' && page.route === '/lead/user-profile-detail'))
  assert.match(appStore, /DEFAULT_USER_PROFILE_DETAIL_PATH = '\/lead\/user-profile-detail'/)
  assert.match(appStore, /'lead\.userProfileDetail': '详情'/)
  assert.match(sidebar, /route\.meta\?\.pageId === 'lead\.userProfileDetail'\s*\?\s*route\.meta\.parentPageId \|\| 'lead\.userProfiles'/)
  assert.match(view, /const router = useRouter\(\)/)
  assert.match(view, /function openProfileDetail\(lenovoId: string\)/)
  assert.match(view, /router\.push\(\{\s*path:\s*'\/lead\/user-profile-detail',\s*query:\s*\{\s*lenovoId\s*\}\s*\}\)/)
  assert.match(view, /#cell-lenovoId="\{ row \}"[^\n]*@click="openProfileDetail\(String\(row\.lenovoId\)\)"/)
  assert.equal((view.match(/@click="openProfileDetail\(String\(row\.lenovoId\)\)"/g) || []).length, 1)
  assert.doesNotMatch(view, /key: 'actions'|#cell-actions/)
})

test('profile detail page exposes overview, three tabs and complete basic information', async () => {
  const view = await read('../src/views/lead/UserProfileDetailView.vue').catch(() => '')
  const columnLabels = name => {
    const block = view.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\]`))?.[1] || ''
    return [...block.matchAll(/label: '([^']+)'/g)].map(match => match[1])
  }

  assert.equal((view.match(/<ContentPageHeader\b/g) || []).length, 1)
  assert.match(view, /title="用户画像"/)
  assert.match(view, /返回用户档案/)
  assert.equal((view.match(/<MetricCard\b/g) || []).length, 4)
  for (const label of ['客户评分', '线索评分', '累计下单金额', '企业分层']) assert.match(view, new RegExp(`label="${label}"`))
  assert.match(view, /<ContentTabs/)
  for (const label of ['基本信息', '用户行为', '打分日志']) assert.match(view, new RegExp(`label: '${label}'`))
  for (const label of ['所属企业信息', '账号详细信息', '订单信息', '积分信息', '优惠券信息', '用户外呼记录', '线索记录', '商机记录']) assert.match(view, new RegExp(label))
  assert.deepEqual(columnLabels('leadRecordColumns'), ['oneid', '线索编号', '线索状态', '所属IS', 'leads质量', '线索创建时间'])
  assert.deepEqual(columnLabels('opportunityRecordColumns'), ['商机编号', '商机阶段', '所属IS', '商机总金额（万）', '商机CA', '预计落单时间', '商机创建时间'])
  assert.deepEqual(columnLabels('recordColumns'), ['Sales ITCode', '外呼时间', '接通状态'])
  assert.deepEqual(columnLabels('scoreColumns'), ['规则名称', '评分类型', '加/减分', '分值', '调整前', '调整后', '调整原因', '操作人', '记录时间'])
  assert.match(view, /<DataTable :columns="recordColumns" :rows="detail\.records\.outboundCalls" row-key="salesItcode"/)
  assert.match(view, /<DataTable :columns="leadRecordColumns" :rows="detail\.records\.leads" row-key="leadId"/)
  assert.match(view, /<DataTable :columns="opportunityRecordColumns" :rows="detail\.records\.opportunities" row-key="opportunityId"/)
  assert.match(view, /behaviorSummary/)
  for (const label of ['消费情况', '最近一次购买时间', '近一年购买频率', '近一年购买金额', '客户分层', '活跃情况', '近7天访问次数', '近30天访问次数', '次日访问平均时长']) assert.match(view, new RegExp(label))
  for (const label of ['规则名称', '加\/减分', '分值']) assert.match(view, new RegExp(label))
  assert.match(view, /scoreLogs/)
  assert.match(view, /role="tabpanel"/)
  assert.match(view, /未找到用户档案/)
  for (const label of ['查看订单详情', '查看积分详情', '查看优惠券详情']) {
    assert.match(view, new RegExp(`<button class="commerce-card-action" type="button">${label}<\\/button>`))
  }
  assert.match(view, /\.commerce-card-action\s*\{[^}]*margin-top:\s*auto;[^}]*color:\s*var\(--color-primary\);/s)
  assert.match(view, /container-type:\s*inline-size/)
  assert.match(view, /overflow-x:\s*clip/)
  assert.match(view, /@container \(max-width:\s*1039px\)/)
  assert.match(view, /@container \(max-width:\s*719px\)/)
  assert.doesNotMatch(view, /v-html|NativeWorkbenchPage/)
})

test('user profile list exposes an accessible manual scoring dialog', async () => {
  const view = await read('../src/views/lead/UserProfilesView.vue').catch(() => '')

  assert.match(view, />打分<\/button>/)
  assert.match(view, /aria-labelledby="manual-score-title"/)
  assert.match(view, /id="manual-score-title">手动打分/)
  for (const label of ['Lenovo ID', '用户分', '加/减分', '分数', '备注']) assert.match(view, new RegExp(label))
  assert.match(view, /:value="manualScoreTargetId"[^>]+readonly/)
  assert.match(view, /:value="manualScoreTarget\?\.score \?\? ''"[^>]+aria-label="用户分"[^>]+readonly/)
  assert.match(view, /@click="saveManualScore">保存<\/button><button[^>]+@click="closeManualScore">关闭<\/button>/)
  assert.match(view, /applyManualScore/)
  assert.match(view, /manualScoreForm\.direction/)
  assert.match(view, /manualScoreForm\.remark/)
  assert.match(view, /\.profile-modal-layer\s*\{[^}]*background:\s*var\(--color-overlay,\s*color-mix\(in srgb,\s*var\(--color-text\) 40%,\s*transparent\)\);[^}]*backdrop-filter:\s*none;/s)
})

test('user profile page composes the approved filter, summary and list components', async () => {
  const view = await read('../src/views/lead/UserProfilesView.vue').catch(() => '')

  assert.equal((view.match(/<ContentPageHeader\b/g) || []).length, 1)
  assert.match(view, /title="用户档案"/)
  assert.match(view, /data-filter-layout/)
  assert.match(view, /<FilterField[^>]*layout="placeholder"[^>]*label="注册日期"/)
  assert.match(view, /import PointsSelect from '@\/views\/points\/PointsSelect\.vue'/)
  assert.match(view, /<PointsSelect\b[^>]*v-model="draftFilters\[filter\.key\]"[^>]*inline-label/)
  assert.match(view, /aria-label="用户属性筛选规则"/)
  assert.match(view, /aria-label="用户行为筛选规则"/)
  assert.match(view, /<template #relations>\s*<RuleLogicToggle\b[^>]*v-model="draftFilters\.groupLogic"[^>]*aria-label="属性与行为规则关系"/)
  assert.match(view, /<MetricGrid/)
  assert.match(view, /<MetricCard/)
  assert.match(view, /<ListSurface/)
  assert.match(view, /<DataTable/)
  assert.match(view, /<Pagination/)
  assert.match(view, /<FeedbackState/)
  assert.match(view, /key: 'memberLevel', label: '会员等级', values: \['全部', '黄金会员', '白银会员', '钻石会员'\]/)
  assert.doesNotMatch(view, /v-html|NativeWorkbenchPage/)
})

test('member level base filter uses gold silver and diamond data values', async () => {
  const { USER_PROFILES, createDefaultProfileFilters, queryUserProfiles } = await service()
  assert.deepEqual([...new Set(USER_PROFILES.map(item => item.memberLevel))].sort(), ['白银会员', '钻石会员', '黄金会员'].sort())

  for (const memberLevel of ['黄金会员', '白银会员', '钻石会员']) {
    const result = queryUserProfiles({ filters: { ...createDefaultProfileFilters(), memberLevel } })
    assert.equal(result.error, '')
    assert.ok(result.total > 0, `${memberLevel}应有可筛选的演示用户`)
    assert.ok(result.items.every(item => item.memberLevel === memberLevel))
  }
})

test('user profile mock catalog contains 20 unique and representative records', async () => {
  const { USER_PROFILES } = await service()
  const values = key => new Set(USER_PROFILES.map(item => item[key]))

  assert.equal(USER_PROFILES.length, 20)
  assert.equal(values('lenovoId').size, 20)
  assert.deepEqual([...values('memberLevel')].sort(), ['黄金会员', '白银会员', '钻石会员'].sort())
  assert.deepEqual([...values('memberGroup')].sort(), ['企业采购组', '渠道会员组', '个人会员组'].sort())
  assert.deepEqual([...values('enterpriseScale')].sort(), ['B3', 'B4', 'B5'])
  assert.deepEqual([...values('boundStatus')].sort(), ['已绑定', '未绑定'].sort())
  assert.deepEqual([...values('reachStatus')].sort(), ['已触达', '未触达'].sort())
  assert.deepEqual([...values('outbound')].sort(), ['已呼', '未呼'].sort())
  assert.deepEqual([...values('litigationStatus')].sort(), ['有诉讼', '无诉讼'].sort())
  const filterableRegions = new Set(['北京市', '上海市', '江苏省', '浙江省', '湖北省', '四川省', '广东省', '陕西省'])
  const filterableChannels = new Set(['官网注册', '销售邀请', '活动注册'])
  assert.ok(USER_PROFILES.every(item => filterableRegions.has(item.region)), '每条 Mock 地域都应可由属性筛选选择')
  assert.ok(USER_PROFILES.every(item => filterableChannels.has(item.channel)), '每条 Mock 注册通路都应可由基础筛选选择')
  assert.ok(USER_PROFILES.every(item => item.behaviors.length > 0))
})

test('user profile page shares one attribute rule editor across the page and custom overview', async () => {
  const view = await read('../src/views/lead/UserProfilesView.vue')
  assert.match(view, /import UserProfileAttributeRules from '@\/components\/lead\/UserProfileAttributeRules\.vue'/)
  assert.equal((view.match(/<UserProfileAttributeRules/g) || []).length, 2)
  assert.doesNotMatch(view, /attributeFieldOptions|attributeFieldLabels|attributeOperatorLabels/)

  const editor = await read('../src/components/lead/UserProfileAttributeRules.vue')
  assert.equal((editor.match(/<PointsSelect\b/g) || []).length, 3)
  assert.doesNotMatch(editor, /<select\b/)
  assert.doesNotMatch(editor, /ATTRIBUTE_DATE_MODE_OPTIONS|时间范围类型|updateDateMode/)
  assert.match(editor, /definitionFor\(rule\)\.valueType === 'enum'/)
  assert.match(editor, /definitionFor\(rule\)\.valueType === 'text'/)
  assert.match(editor, /definitionFor\(rule\)\.valueType === 'integer'/)
  assert.match(editor, /rule\.operator === 'between'/)
  assert.match(editor, /requiresValue/)
  assert.match(editor, /aria-label/)
})

test('profile and attribute date filters share the accessible dual-month range picker', async () => {
  const [view, editor, picker] = await Promise.all([
    read('../src/views/lead/UserProfilesView.vue'),
    read('../src/components/lead/UserProfileAttributeRules.vue'),
    read('../src/components/content/DateRangePicker.vue').catch(() => '')
  ])

  assert.match(view, /import DateRangePicker from '@\/components\/content\/DateRangePicker\.vue'/)
  assert.match(view, /<DateRangePicker[^>]*v-model:start="draftFilters\.startDate"[^>]*v-model:end="draftFilters\.endDate"/s)
  assert.match(editor, /import DateRangePicker from '@\/components\/content\/DateRangePicker\.vue'/)
  assert.match(editor, /<DateRangePicker[^>]*v-model:start="rule\.value"[^>]*v-model:end="rule\.valueEnd"/s)
  assert.doesNotMatch(editor, /v-if="rule\.valueMode === 'point' \|\| rule\.valueMode === 'range'"/)
  assert.match(editor, /\.attribute-rule-row > :deep\(\.date-range-picker\)\s*\{[^}]*flex:\s*1 0 100%/s)

  assert.match(picker, /QUICK_DATE_RANGE_OPTIONS/)
  assert.match(picker, /v-for="shortcut in QUICK_DATE_RANGE_OPTIONS"/)
  assert.equal((picker.match(/class="date-range-calendar"/g) || []).length, 2)
  assert.match(picker, /aria-label="关闭日期选择器"/)
  assert.match(picker, /@keydown\.esc\.capture\.stop\.prevent="closePicker\(\)"/)
})

test('behavior rules reuse the shared dual-month date range picker', async () => {
  const editor = await read('../src/components/lead/UserProfileBehaviorRules.vue')
  assert.equal((editor.match(/<PointsSelect\b/g) || []).length, 6)
  assert.doesNotMatch(editor, /<select\b/)
  assert.match(editor, /:mode="rule\.dateMode === 'point' \? 'single' : 'range'"/)

  assert.match(editor, /import DateRangePicker from '@\/components\/content\/DateRangePicker\.vue'/)
  assert.match(editor, /<DateRangePicker[^>]*v-model:start="rule\.dateValue"[^>]*v-model:end="rule\.dateEnd"/s)
  assert.doesNotMatch(editor, /type="date"/)
})

test('enterprise level rule options match the migrated profile levels', async () => {
  const { ATTRIBUTE_FIELD_DEFINITIONS } = await service()
  const memberLevel = ATTRIBUTE_FIELD_DEFINITIONS.find(item => item.field === 'memberLevel')

  assert.deepEqual(memberLevel?.options, ['黄金会员', '白银会员', '钻石会员'])
})

test('detail static tab preserves the active Lenovo ID route', async () => {
  const [router, appStore, topbar] = await Promise.all([
    read('../src/router/index.ts'),
    read('../src/stores/app.ts'),
    read('../src/components/shell/topbar/WorkbenchTopbar.vue')
  ])

  assert.match(router, /!failure && pageId === 'lead\.userProfileDetail'\) rememberUserProfileDetailPath\(to\.fullPath\)/)
  assert.match(appStore, /rememberUserProfileDetailPath\(path: string\) \{\s*userProfileDetailPath = path/)
  assert.match(appStore, /'lead\.userProfileDetail': userProfileDetailPath/)
  assert.match(topbar, /const path = pageIdToPath\(pageId\)\s*if \(path\) router\.push\(path\)/)
})

test('attribute and behavior editors expose independent group-level AND OR controls', async () => {
  const [attributeEditor, behaviorEditor, toggle] = await Promise.all([
    read('../src/components/lead/UserProfileAttributeRules.vue'),
    read('../src/components/lead/UserProfileBehaviorRules.vue'),
    read('../src/components/content/RuleLogicToggle.vue').catch(() => '')
  ])

  for (const editor of [attributeEditor, behaviorEditor]) {
    assert.match(editor, /import RuleLogicToggle from '@\/components\/content\/RuleLogicToggle\.vue'/)
    assert.match(editor, /<RuleLogicToggle/)
    assert.match(editor, /function setGroupConnector/)
    assert.doesNotMatch(editor, /第 \$\{index \+ 1\} 条(?:属性|行为)规则关系/)
  }
  assert.match(attributeEditor, /connector:\s*groupConnector\.value \|\| 'and'/)
  assert.match(behaviorEditor, /connector:\s*groupConnector\.value \|\| 'and'/)
  assert.match(toggle, />且<\/button>/)
  assert.match(toggle, />或<\/button>/)
  assert.match(toggle, /aria-pressed/)
  const view = await read('../src/views/lead/UserProfilesView.vue')
  assert.equal((view.match(/<RuleLogicToggle\b/g) || []).length, 2)
})

test('rule group toolbars stay in normal flow above their rule rows', async () => {
  const [attributeEditor, behaviorEditor] = await Promise.all([
    read('../src/components/lead/UserProfileAttributeRules.vue'),
    read('../src/components/lead/UserProfileBehaviorRules.vue')
  ])

  for (const editor of [attributeEditor, behaviorEditor]) {
    assert.match(editor, /class="rule-group-header"/)
    assert.match(editor, /class="rule-group-title"/)
    assert.match(editor, /\.rule-group-header\s*\{[^}]*display:\s*flex/s)
    assert.match(editor, /\.rule-toolbar\s*\{[^}]*margin-inline-start:\s*auto/s)
    assert.doesNotMatch(editor, /\.rule-toolbar\s*\{[^}]*position:\s*absolute/s)
  }
})

test('rule group legends use the registered accessible clipping pattern without negative spacing', async () => {
  const [attributeRules, behaviorRules] = await Promise.all([
    read('../src/components/lead/UserProfileAttributeRules.vue'),
    read('../src/components/lead/UserProfileBehaviorRules.vue')
  ])
  for (const source of [attributeRules, behaviorRules]) {
    assert.doesNotMatch(source, /margin:\s*-1px/)
    assert.match(source, /clip-path:\s*inset\(50%\)/)
  }
})

test('user profile page shares one behavior rule editor with every variable branch', async () => {
  const view = await read('../src/views/lead/UserProfilesView.vue')
  assert.match(view, /import UserProfileBehaviorRules from '@\/components\/lead\/UserProfileBehaviorRules\.vue'/)
  assert.equal((view.match(/<UserProfileBehaviorRules/g) || []).length, 2)
  assert.doesNotMatch(view, /class="behavior-rule-row"/)

  const editor = await read('../src/components/lead/UserProfileBehaviorRules.vue')
  assert.match(editor, /BEHAVIOR_DEFINITIONS/)
  assert.match(editor, /BEHAVIOR_DATE_MODE_OPTIONS/)
  assert.match(editor, /rule\.dateMode === 'range'/)
  assert.match(editor, /rule\.dateMode === 'pastDays'/)
  assert.match(editor, /dimensionDefinition\(rule\)\?\.valueType === 'enum'/)
  assert.match(editor, /rule\.metricOperator === 'between'/)
  assert.match(editor, /onActionChange/)
  assert.match(editor, /aria-label=/)
})

test('user profile page provides accessible custom overview and predictable batch actions', async () => {
  const view = await read('../src/views/lead/UserProfilesView.vue').catch(() => '')

  assert.match(view, /\+ 自定义概览/)
  assert.match(view, /role="dialog"/)
  assert.match(view, /aria-modal="true"/)
  assert.match(view, /useDialogFocusManager/)
  assert.match(view, /overviewNameError/)
  assert.match(view, /queryUserProfiles\(\{ filters: overviewFilters, pageSize: 1 \}\)\.error/)
  assert.match(view, /loadCustomOverviews\(pocLocalStorage\)/)
  assert.match(view, /saveCustomOverviews\(pocLocalStorage/)
  assert.match(view, /serializeUserProfilesCsv/)
  assert.match(view, /downloadTextFile/)
  assert.match(view, /selectedIds\.size/)
  assert.match(view, /已选择 \{\{ selectedIds\.size \}\} 条/)
  assert.match(view, /指定业务/)
  assert.match(view, /解绑销售/)
  assert.match(view, /明文导出/)
  assert.match(view, /批量更新/)
})

test('user profile page follows container-width layout and keeps overflow inside the table', async () => {
  const view = await read('../src/views/lead/UserProfilesView.vue').catch(() => '')

  assert.match(view, /container-type:\s*inline-size/)
  assert.match(view, /@container \(max-width:\s*1039px\)/)
  assert.match(view, /@container \(max-width:\s*719px\)/)
  assert.match(view, /overflow-x:\s*clip/)
  assert.match(view, /grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/)
  assert.match(view, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(view, /grid-template-columns:\s*minmax\(0, 1fr\)/)
})

test('reset restores the default date range and clears rule rows', async () => {
  const view = await read('../src/views/lead/UserProfilesView.vue').catch(() => '')
  assert.match(view, /const appliedFilters = ref<ProfileFilters>\(createResetFilters\(\)\)/)
  assert.match(view, /function createResetFilters\(\): ProfileFilters/)
  assert.match(view, /attributeRules:\s*\[\]/)
  assert.match(view, /behaviorRules:\s*\[\]/)
  assert.match(view, /Object\.assign\(draftFilters, createResetFilters\(\)\)/)
})

test('complex profile rules stay outside the shared base-condition grid', async () => {
  const view = await read('../src/views/lead/UserProfilesView.vue').catch(() => '')
  const baseGrid = view.match(/<div class="profile-base-filters" data-filter-grid>([\s\S]*?)<\/div>\s*\n\s*<div class="profile-rule-layout">/)?.[1] || ''
  const selectFilters = view.match(/const baseSelectFilters = \(\[([\s\S]*?)\] as const\)/)?.[1] || ''

  assert.match(view, /<form data-filter-layout class="profile-filter-form"/)
  assert.match(baseGrid, /<FilterField[^>]*data-filter-condition[^>]*label="注册日期"/)
  assert.match(baseGrid, /<PointsSelect\b[^>]*v-for="filter in baseSelectFilters"[^>]*data-filter-condition/)
  assert.deepEqual([...selectFilters.matchAll(/key: '([^']+)'/g)].map(match => match[1]), [
    'channel', 'memberGroup', 'memberLevel', 'boundStatus'
  ])
  assert.match(view, /<div class="profile-filter-actions" data-filter-actions>/)
  assert.doesNotMatch(baseGrid, /profile-rule-layout/)
})
