import assert from 'node:assert/strict'
import test, { after, afterEach } from 'node:test'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'vite'
import { createRenderer, createSSRApp, h, nextTick, reactive, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { scenarioPmActor } from './helpers/scenarioActors.mjs'

const host = createHttpServer()
const server = await createServer({ root: new URL('..', import.meta.url).pathname, logLevel: 'error', server: { middlewareMode: true, hmr: { server: host } }, appType: 'custom' })
const [{ default: Composer }, { default: Panel }, domain, testing] = await Promise.all([
  server.ssrLoadModule('/src/views/agent/ScenarioSkillPackageComposer.vue'), server.ssrLoadModule('/src/views/agent/ScenarioPackageTrialPanel.vue'), server.ssrLoadModule('/src/domain/scenarioSkillPackages.js'), server.ssrLoadModule('/src/domain/scenarioPackageTesting.js')
])
const { default: Summary } = await server.ssrLoadModule('/src/views/agent/ScenarioTestReportSummary.vue')
const renderer = createRenderer({ createElement: () => ({}), createText: () => ({}), createComment: () => ({}), insert() {}, remove() {}, setText() {}, setElementText() {}, patchProp() {}, parentNode: () => null, nextSibling: () => null })
const mounted = []
afterEach(() => { for (const app of mounted.splice(0)) app.unmount() })
after(async () => { await server.close(); host.close() })
function mount(Component, values) {
  const props = reactive(values), events = []; let state
  const app = renderer.createApp({ setup() {
    state = Component.setup(props, { expose() {}, emit(name, value) {
      events.push([name, value]); if (name === 'update:modelValue') props.modelValue = value; if (name === 'update:report') props.report = value
    } }); return () => h('div')
  } })
  app.provide(ssrContextKey, {}); app.mount({}); mounted.push(app)
  return { props, state, events, app }
}
const skills = [['employee-certification-insight', 'v1.0.0'], ['workplace-segment-operations', 'v1.2.0']].map(([id, version]) => ({ id, version, name: id, menu: id, description: 'Skill 默认任务说明', status: 'published', onlineStatus: 'published', online: version, permissions: { menu: [id], skill: [id], data: [id], action: [id] } }))
const actor = scenarioPmActor('ui-meeting-owner', skills)
function step(index, predecessorIds = []) { return { ...domain.createPinnedScenarioStep(skills[index % 2], { id: `n${index}`, task: `分析节点 ${index} 数据`, expectedOutput: '分析结果', required: true }), predecessorIds } }
function trial(decision = false) {
  const steps = decision ? [step(0), step(1, ['n0']), step(2, ['n0'])] : [step(0), step(1, ['n0'])]
  if (decision) steps[0].branchDecision = { mode: 'first-match', unknownHandling: 'ask', branches: [{ targetId: 'n1', condition: '需要分析' }, { targetId: 'n2', condition: '', isDefault: true }] }
  const draft = { id: 'meeting-ui', name: '会议 UI', englishName: 'meeting-ui', description: '', targetAudience: '', ownerId: actor.id, steps }
  return { draft, skills, actor, modelValue: { ...testing.createScenarioSimulationRequest(draft), mockDataPhase: 'retry' }, report: null }
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

test('adding the same Skill creates independent blank-task nodes with unique identities', async () => {
  const f = mount(Composer, { skills, modelValue: [] })
  f.state.addSkill(skills[0].id); await nextTick(); f.state.addSkill(skills[0].id); await nextTick()
  assert.equal(f.props.modelValue.length, 2)
  assert.equal(new Set(f.props.modelValue.map(item => item.id)).size, 2)
  assert.ok(f.props.modelValue.every(item => item.skillId === skills[0].id && item.task === ''))
  f.state.updateSelectedStep({ task: '只更新第二个节点' })
  assert.equal(f.props.modelValue[0].task, '')
  assert.equal(f.props.modelValue[1].task, '只更新第二个节点')
})

test('ordinary nodes reject fan-out and all nodes reject joins, while explicit decision fan-out works', async () => {
  const f = mount(Composer, { skills, modelValue: [step(0), step(1), step(2)] })
  assert.equal(f.state.connectNodes('n0', 'n1'), true); await nextTick()
  assert.match(f.state.connectionProblem('n0', 'n2'), /普通 Skill/)
  assert.match(f.state.connectionProblem('n2', 'n1'), /一个上游/)
  f.state.insertDecision('n0'); await nextTick()
  assert.equal(f.props.modelValue[0].branchDecision.unknownHandling, 'ask')
  assert.equal(f.state.connectNodes('n0', 'n2'), true); await nextTick()
  assert.deepEqual(f.props.modelValue[0].branchDecision.branches.map(item => item.targetId), ['n1', 'n2'])
  f.state.removeDecision('n0'); await nextTick()
  assert.equal(f.props.modelValue.length, 3)
  assert.deepEqual(f.props.modelValue[2].predecessorIds, ['n0'], 'legacy-invalid connections are preserved for explicit correction')
  assert.match(f.state.workflowScopeReasons.value.join(' '), /普通.*下游/)
})

test('unknown handling and default branch stay in the decision and latest version display is singular', async () => {
  const values = trial(true)
  const f = mount(Composer, { skills, modelValue: values.draft.steps })
  f.state.selectDecision('n0'); f.state.updateUnknownHandling('default'); await nextTick()
  assert.equal(f.props.modelValue[0].branchDecision.unknownHandling, 'default')
  assert.equal(f.props.modelValue[1].kind, 'required')
  f.state.setDefaultBranch('n1', true); await nextTick()
  assert.equal(f.props.modelValue[0].branchDecision.branches.at(-1).targetId, 'n1')
  assert.equal(f.state.latestVersion({ ...step(0), pinnedVersion: 'v0.0.1' }), 'v1.0.0')
})

test('trial shows plan then per-node progress and emits no final report until every node completes', async () => {
  const f = mount(Panel, trial())
  const run = f.state.runTrial()
  assert.match(f.state.progressLabel.value, /生成模拟执行计划/)
  assert.equal(f.props.report, null)
  await f.state.runTrial()
  await delay(390)
  assert.equal(f.state.nodeProgress.value.n0, 'running')
  assert.equal(f.state.nodeProgress.value.n1, 'waiting')
  assert.equal(f.props.report, null)
  await delay(360)
  assert.equal(f.state.progressReport.value.nodes.length, 1)
  assert.equal(f.state.nodeProgress.value.n1, 'running')
  assert.equal(f.props.report, null)
  await run
  assert.equal(f.props.report.nodes.length, 2)
  assert.equal(f.events.filter(([name, value]) => name === 'update:report' && value).length, 1)
  assert.equal(f.state.running.value, false)
  assert.equal(f.props.report.executionPerformed, false)
})

test('returning to editing and unmounting cancel simulations without saving old reports', async () => {
  const f = mount(Panel, trial())
  const run = f.state.runTrial(); await delay(390)
  f.state.returnToChain('n0'); await run
  assert.equal(f.state.running.value, false)
  assert.equal(f.props.report, null)
  assert.ok(f.events.some(([name, id]) => name === 'edit-chain' && id === 'n0'))
  const g = mount(Panel, trial()); const old = g.state.runTrial(); await nextTick(); g.app.unmount(); await old
  assert.equal(g.props.report, null)
  assert.equal(g.events.some(([name, value]) => name === 'update:report' && value), false)
})

test('optional request is preserved in report; blank input still runs from configuration', async () => {
  const f = mount(Panel, trial())
  f.state.updateInput('仅分析本周认证人群'); await nextTick()
  await f.state.runTrial()
  assert.equal(f.props.report.request.input, '仅分析本周认证人群')
  assert.ok(f.props.report.nodes[0].inputs.some(item => item.source === 'run' && item.value.includes('本周认证')))
  f.state.updateInput(''); await nextTick(); await f.state.runTrial()
  assert.equal(f.props.report.request.input, '')
  assert.ok(f.props.report.nodes[0].inputs.some(item => item.source === 'run' && item.value.trim()))
})

test('unknown decisions pause and explicit branch selection clears unknown before successful retry', async () => {
  const f = mount(Panel, trial(true))
  await f.state.toggleUnknownAndRetry('n0')
  assert.deepEqual(f.props.report.request.unknownDecisionIds, ['n0'])
  assert.equal(f.props.report.nodes[0].status, 'blocked')
  assert.match(f.props.report.nodes[0].errors.join(' '), /无法判断.*补充/)
  await f.state.toggleDecisionBranchAndRetry('n0', 'n1')
  assert.deepEqual(f.props.report.request.unknownDecisionIds, [])
  assert.ok(f.props.report.nodes.every(node => node.status !== 'blocked'))
})

test('changing configuration mid-run cannot save stale evidence', async () => {
  const f = mount(Panel, trial())
  const run = f.state.runTrial(); await delay(390)
  f.props.draft.steps[0].task = '中途更改任务'
  await run
  assert.equal(f.props.report, null)
  assert.match(f.state.error.value, /配置或权限已变化/)
})


test('trial input display distinguishes an explicit request from the configured-scene fallback', async () => {
  const values = trial()
  const request = { ...values.modelValue, input: '仅分析本周认证人群', mockDataPhase: 'retry' }
  const report = testing.runScenarioSimulation(values.draft, skills, request, actor)
  const html = await renderToString(createSSRApp({ render: () => h(Summary, { report, steps: values.draft.steps, resultsOnly: true }) }))
  assert.match(html, /data-run-request[^>]*>仅分析本周认证人群/)
  assert.doesNotMatch(html, /从场景配置启动。/)
  const empty = testing.runScenarioSimulation(values.draft, skills, { ...request, input: '' }, actor)
  const blank = await renderToString(createSSRApp({ render: () => h(Summary, { report: empty, steps: values.draft.steps, resultsOnly: true }) }))
  assert.match(blank, /从场景配置启动。/)
  assert.doesNotMatch(blank, /data-run-request/)
})


test('legacy decisions without unknownHandling display ask consistently with runtime without rewriting stored metadata', async () => {
  const values = trial(true)
  delete values.draft.steps[0].branchDecision.unknownHandling
  const original = structuredClone(values.draft.steps)
  const Wrapped = { ...Composer, setup(props, context) {
    const state = Composer.setup(props, context)
    state.selectedDecisionId.value = 'n0'
    return state
  } }
  const html = await renderToString(createSSRApp({ render: () => h(Wrapped, { skills, modelValue: values.draft.steps }) }))
  assert.match(html, /无法判断时<\/span><select[^>]*value="ask"/)
  const report = testing.runScenarioSimulation(values.draft, skills, { ...values.modelValue, unknownDecisionIds: ['n0'] }, actor)
  assert.match(report.nodes[0].errors.join(' '), /无法判断.*补充/)
  assert.deepEqual(values.draft.steps, original, 'displaying the compatible default must not silently rewrite saved nodes')
})


test('decision mode defaults to first match and changing mode preserves conditions, order and unknown policy', async () => {
  const values = trial(true)
  const f = mount(Composer, { skills, modelValue: values.draft.steps })
  f.state.selectDecision('n0')
  const before = structuredClone(values.draft.steps[0].branchDecision)
  f.state.updateDecisionMode('all-match'); await nextTick()
  assert.deepEqual(f.props.modelValue[0].branchDecision, { ...before, mode: 'all-match' })
  f.state.updateDecisionMode('first-match'); await nextTick()
  assert.deepEqual(f.props.modelValue[0].branchDecision, before)
  const noDecision = mount(Composer, { skills, modelValue: [step(0), step(1, ['n0'])] })
  noDecision.state.insertDecision('n0'); await nextTick()
  assert.equal(noDecision.props.modelValue[0].branchDecision.mode, 'first-match')
})

test('composer, detail and trial show the configured first or all matching mode', async () => {
  const { default: Graph } = await server.ssrLoadModule('/src/views/agent/ScenarioGraphSummary.vue')
  const Wrapped = { ...Composer, setup(props, context) {
    const state = Composer.setup(props, context); state.selectedDecisionId.value = 'n0'; return state
  } }
  for (const [mode, label, description] of [['first-match', '首个匹配', '只执行第一个满足条件的分支'], ['all-match', '全部匹配', '执行所有满足条件的分支']]) {
    const values = trial(true)
    values.draft.steps[0].branchDecision.mode = mode
    const composer = await renderToString(createSSRApp({ render: () => h(Wrapped, { skills, modelValue: values.draft.steps }) }))
    assert.match(composer, new RegExp('匹配方式</span><select[^>]*value="' + mode + '"'))
    assert.match(composer, new RegExp('<small[^>]*>' + label + '</small>'))
    assert.match(composer, new RegExp(description))
    const detail = await renderToString(createSSRApp({ render: () => h(Graph, { steps: values.draft.steps }) }))
    assert.match(detail, new RegExp('分支决策：' + label))
    values.report = testing.runScenarioSimulation(values.draft, skills, values.modelValue, actor)
    const panel = await renderToString(createSSRApp({ render: () => h(Panel, values) }))
    assert.match(panel, new RegExp('分支决策 · ' + label))
    assert.match(panel, new RegExp(description))
    const reportSummary = await renderToString(createSSRApp({ render: () => h(Summary, { report: values.report, steps: values.draft.steps }) }))
    assert.match(reportSummary, new RegExp('2 条分支 · ' + label))
  }
})
