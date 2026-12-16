import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const read = path => readFile(new URL(path, import.meta.url), 'utf8')
let serviceModule
const service = async () => {
  if (!serviceModule) {
    const source = await read('../src/services/userDashboard.ts')
    const output = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    }).outputText
    serviceModule = import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`)
  }
  return serviceModule
}

test('user dashboard uses the same five score bands and colors as the lead dashboard', async () => {
  const { USER_SCORE_BANDS, USER_SCORE_COLORS } = await service()
  assert.deepEqual(USER_SCORE_BANDS, ['0-20分', '21-40分', '41-60分', '61-80分', '81-100分'])
  assert.deepEqual(USER_SCORE_COLORS, ['#EAF3FF', '#CFE3F8', '#9FC4EA', '#6EA2D7', '#3F78C5'])
})

test('user dashboard defaults to a rolling seven-day range across month and year boundaries', async () => {
  const { USER_DASHBOARD_PERIODS, createDefaultUserDashboardRange, queryUserDashboard, resolveUserDashboardPeriodRange } = await service()
  assert.deepEqual(USER_DASHBOARD_PERIODS.map(item => item.label), ['今日', '近一周', '本月', '本季度', '本年'])
  const now = new Date('2026-12-02T10:00:00+08:00')
  const defaultRange = createDefaultUserDashboardRange(now)
  assert.deepEqual(defaultRange, { startDate: '2026-11-26', endDate: '2026-12-02' })
  assert.deepEqual(resolveUserDashboardPeriodRange('day', now), { startDate: '2026-12-02', endDate: '2026-12-02' })
  assert.deepEqual(resolveUserDashboardPeriodRange('week', now), { startDate: '2026-11-26', endDate: '2026-12-02' })
  assert.deepEqual(resolveUserDashboardPeriodRange('week', new Date('2026-01-03T10:00:00+08:00')), {
    startDate: '2025-12-28',
    endDate: '2026-01-03'
  })
  assert.deepEqual(resolveUserDashboardPeriodRange('quarter', now), { startDate: '2026-10-01', endDate: '2026-12-02' })
  assert.deepEqual(resolveUserDashboardPeriodRange('year', now), { startDate: '2026-01-01', endDate: '2026-12-02' })
  assert.deepEqual(queryUserDashboard(defaultRange).data.trend.map(item => item.date), [
    '2026-11-26',
    '2026-11-27',
    '2026-11-28',
    '2026-11-29',
    '2026-11-30',
    '2026-12-01',
    '2026-12-02'
  ])
})

test('user dashboard query returns four complete sections and rejects reversed dates', async () => {
  const { queryUserDashboard } = await service()
  const result = queryUserDashboard({ startDate: '2026-11-01', endDate: '2026-12-02' })
  assert.equal(result.error, '')
  assert.deepEqual(Object.keys(result.data.overview), ['enterpriseMembers', 'newMembersYesterday', 'upgradedDiamondYesterday', 'orderingUsersYesterday'])
  assert.ok(result.data.trend.length >= 5)
  assert.deepEqual(Object.keys(result.data.trend[0]), ['date', 'totalMembers', 'diamondMembers', 'silverMembers', 'goldMembers'])
  assert.deepEqual(result.data.levelDistribution.map(item => item.name), ['钻石会员', '白银会员', '黄金会员'])
  assert.deepEqual(result.data.scoreDistribution.map(item => item.name), ['0-20分', '21-40分', '41-60分', '61-80分', '81-100分'])
  assert.deepEqual(queryUserDashboard({ startDate: '2026-12-02', endDate: '2026-11-01' }), {
    error: '开始日期不能晚于结束日期。',
    data: null
  })
  assert.deepEqual(queryUserDashboard({ startDate: '', endDate: '2026-12-02' }), {
    error: '请选择完整的开始和结束日期。',
    data: null
  })
  assert.deepEqual(queryUserDashboard({ startDate: 'not-a-date', endDate: '2026-12-02' }), {
    error: '请选择有效的开始和结束日期。',
    data: null
  })
})

test('user dashboard is registered as a native T3 page before user profiles', async () => {
  const [appStore, router, extensionsText] = await Promise.all([
    read('../src/stores/app.ts'),
    read('../src/router/index.ts'),
    read('../design-page-extensions.json')
  ])
  const leadBlock = appStore.match(/\n  lead:\s*\{[\s\S]*?\n  \}/)?.[0] || ''
  assert.match(leadBlock, /'lead\.userDashboard': \{ label: '用户看板', path: '\/lead\/user-dashboard' \}/)
  assert.ok(leadBlock.indexOf("'lead.userDashboard'") < leadBlock.indexOf("'lead.userProfiles'"))
  assert.ok(leadBlock.indexOf("'lead.score'") < leadBlock.indexOf("'lead.userDashboard'"))
  assert.equal((leadBlock.match(/'lead\./g) || []).length, 6)
  assert.match(router, /UserDashboard\s*=\s*\(\) => import\('@\/views\/lead\/UserDashboardView\.vue'\)/)
  assert.match(router, /path: 'lead\/user-dashboard',[\s\S]{0,180}component: UserDashboard,[\s\S]{0,100}pageId: 'lead\.userDashboard'/)
  const page = JSON.parse(extensionsText).pages.find(item => item.pageId === 'lead.userDashboard')
  assert.deepEqual(page, {
    pageId: 'lead.userDashboard',
    label: '用户看板',
    route: '/lead/user-dashboard',
    pageType: 'T3',
    components: ['C1', 'C2', 'C3', 'C4', 'C5', 'C9'],
    implementation: 'O1',
    visualStatus: 'VA-0',
    remainingStates: ['使用本地演示会员聚合数据，未接入真实会员服务', '本轮筛选、图表与响应式验收见独立验证']
  })
})

test('user dashboard page composes the approved filters, four sections and resilient charts', async () => {
  const [view, trend, donut] = await Promise.all([
    read('../src/views/lead/UserDashboardView.vue'),
    read('../src/views/lead/userDashboard/UserDashboardTrendChart.vue'),
    read('../src/views/lead/userDashboard/UserDashboardDonutChart.vue')
  ])
  assert.match(view, /title="用户看板"/)
  assert.match(view, /v-for="item in USER_DASHBOARD_PERIODS"/)
  for (const label of ['开始日期', '结束日期', '查询', '重置']) assert.match(view, new RegExp(label))
  for (const label of ['会员概览', '新增会员趋势', '等级概览', '会员评分分布']) assert.match(view, new RegExp(label))
  for (const label of ['企业会员数', '昨日新增会员数', '昨日升级钻石企业会员数', '昨日下单用户数']) assert.match(view, new RegExp(label))
  assert.match(view, /queryUserDashboard/)
  assert.match(view, /resolveUserDashboardPeriodRange/)
  assert.match(view, /container-type:\s*inline-size/)
  assert.match(view, /@container \(max-width:\s*1039px\)/)
  assert.match(view, /grid-template-columns:\s*minmax\(0, 1fr\)/)
  assert.doesNotMatch(view, /v-html|NativeWorkbenchPage/)
  for (const chart of [trend, donut]) {
    assert.match(chart, /import\('echarts'\)/)
    assert.match(chart, /ResizeObserver/)
    assert.match(chart, /chart\?\.dispose\(\)/)
    assert.match(chart, /FeedbackState/)
    assert.match(chart, /role="img"/)
  }
})

test('statistics period uses a readable native select', async () => {
  const view = await read('../src/views/lead/UserDashboardView.vue')
  assert.match(view, /<FilterField label="统计周期" layout="stacked"/)
  assert.match(view, /<FilterField label="开始日期" layout="stacked"/)
  assert.match(view, /<FilterField label="结束日期" layout="stacked"/)
  assert.match(view, /<select[^>]*v-model="period"[^>]*aria-label="统计周期"[^>]*@change="syncPeriodRange"/)
  assert.doesNotMatch(view, /<FilterSelect[^>]*v-model="period"/)
})

test('user dashboard follows the approved hierarchy and area-line chart style', async () => {
  const [view, trend] = await Promise.all([
    read('../src/views/lead/UserDashboardView.vue'),
    read('../src/views/lead/userDashboard/UserDashboardTrendChart.vue')
  ])

  assert.equal((view.match(/class="user-dashboard-panel user-dashboard-panel--wide"/g) || []).length, 2)
  assert.match(view, /user-dashboard-panel--wide[\s\S]{0,500}title="会员概览"/)
  assert.match(view, /user-dashboard-panel--wide[\s\S]{0,500}title="新增会员趋势"/)
  assert.match(view, /\.user-dashboard-panel--wide\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/)
  assert.match(view, /\.user-dashboard-metrics\s*\{[^}]*grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/)
  assert.match(view, /@container \(max-width:\s*1039px\)[\s\S]*\.user-dashboard-metrics\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(view, /@container \(max-width:\s*719px\)[\s\S]*\.user-dashboard-metrics\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/)

  assert.match(trend, /legend:\s*\{\s*bottom:\s*0,\s*left:\s*'center'/)
  assert.match(trend, /grid:\s*\{[^}]*bottom:\s*56/)
  assert.match(trend, /smooth:\s*true/)
  assert.match(trend, /symbol:\s*'circle'/)
  assert.match(trend, /areaStyle:\s*\{\s*opacity:\s*0\.08\s*\}/)
  assert.match(trend, /splitLine:\s*\{\s*lineStyle:\s*\{[^}]*type:\s*'dashed'/)
})
