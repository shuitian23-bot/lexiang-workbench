import assert from 'node:assert/strict'
import test from 'node:test'
import { getScenarioBranchKey as key, getScenarioBranchDecisionReasons, resolveScenarioBranchRoutes } from '../src/domain/scenarioBranchDecision.js'
import { createPinnedScenarioStep, evaluateScenarioTrialForSubmit } from '../src/domain/scenarioSkillPackages.js'
import { createScenarioSimulationRequest, runScenarioSimulation } from '../src/domain/scenarioPackageTesting.js'

const catalog = ['product-knowledge', 'employee-certification-insight', 'voucher-recommend'].map((id, i) => ({
  id, name: id, menu: `menu-${i}`, version: ['v1.0.7', 'v1.0.0', 'v0.1.3'][i],
  online: ['v1.0.7', 'v1.0.0', 'v0.1.3'][i], status: 'published', onlineStatus: 'published',
  permissions: { menu: [`menu:${id}`], skill: [`skill:${id}`], data: [`data:${id}`], action: [`action:${id}`] }
}))
const actor = { id: 'owner', permissions: ['*'] }
const make = handling => {
  const steps = catalog.map((skill, i) => createPinnedScenarioStep(skill, { id: `n${i}`, predecessorIds: i ? ['n0'] : [], task: `任务 ${i}`, expectedOutput: `输出 ${i}` }))
  steps[0].branchDecision = { mode: 'first-match', unknownHandling: handling, branches: [
    { targetId: 'n1', condition: '需要认证分析' }, { targetId: 'n2', condition: '需要权益推荐' }
  ] }
  return { id: 'outcomes', name: '分支处理', englishName: 'branch-outcomes', description: '', targetAudience: '', ownerId: 'owner', steps }
}
const request = item => ({ ...createScenarioSimulationRequest(item), matchedBranchKeys: [key('n0', 'n1')], unknownDecisionIds: ['n0'] })
const run = (item, input) => runScenarioSimulation(item, catalog, input, actor)

test('unable to judge asks without executing a guessed path; clarified retry can submit', () => {
  const item = make('ask')
  const pending = run(item, request(item))
  assert.equal(pending.status, 'blocked')
  assert.match(pending.nodes[0].errors.join(''), /补充本次需求/)
  assert.deepEqual(pending.nodes.slice(1).map(n => n.status), ['skipped', 'skipped'])
  assert.equal(evaluateScenarioTrialForSubmit({ ...item, testReport: pending, testRequest: pending.request }, catalog).ok, false)
  const retry = run(item, { ...request(item), input: '查询本周认证记录', unknownDecisionIds: [] })
  assert.equal(retry.nodes[1].status, 'completed')
  assert.equal(retry.nodes[2].status, 'skipped')
  assert.equal(evaluateScenarioTrialForSubmit({ ...item, testReport: retry, testRequest: retry.request }, catalog).ok, true)
})

test('unable to judge failure does not fall through even when matches exist', () => {
  const item = make('fail')
  const routing = resolveScenarioBranchRoutes(item.steps, [key('n0', 'n1')], [], ['n0'])
  assert.equal(routing.ok, false)
  assert.equal(routing.decisions[0].status, 'failed')
  assert.deepEqual(routing.activeEdges, [])
  assert.match(run(item, request(item)).nodes[0].errors.join(''), /标记失败/)
})

test('unable to judge default requires an explicit default and selects only that branch', () => {
  const item = make('default')
  assert.match(getScenarioBranchDecisionReasons(item.steps).join(''), /指定默认分支/)
  Object.assign(item.steps[0].branchDecision.branches[1], { isDefault: true, condition: '' })
  const routing = resolveScenarioBranchRoutes(item.steps, [key('n0', 'n1')], [], ['n0'])
  assert.equal(routing.ok, true)
  assert.equal(routing.decisions[0].selectedTargetId, 'n2')
  const report = run(item, request(item))
  assert.deepEqual(report.nodes.map(n => n.status), ['completed', 'skipped', 'completed'])
})

test('known non-match is distinct from unable to judge', () => {
  const item = make('ask')
  const routing = resolveScenarioBranchRoutes(item.steps, [], [], [])
  assert.equal(routing.ok, true)
  assert.equal(routing.decisions[0].status, 'skipped')
  assert.deepEqual(routing.activeStepIds, ['n0'])
})

test('optional concrete request falls back to scene configuration without inventing user input', () => {
  const item = make('ask')
  const input = createScenarioSimulationRequest(item)
  assert.equal(input.input, '')
  const report = run(item, input)
  assert.notEqual(report.status, 'blocked')
  assert.match(report.nodes[0].inputs[0].value, /场景：分支处理/)
  assert.match(report.nodes[0].inputs[0].value, /任务：任务 0/)
  assert.equal(report.request.input, '')
  const concrete = run(item, { ...input, input: '仅分析本周认证情况' })
  assert.equal(concrete.nodes[0].inputs[0].value, '仅分析本周认证情况')
  assert.notEqual(concrete.fingerprint, report.fingerprint)
})


test('all-match carries all matching outputs, first-match keeps only the first', () => {
  const item = make('ask')
  const matches = [key('n0', 'n1'), key('n0', 'n2')]
  assert.deepEqual(resolveScenarioBranchRoutes(item.steps, matches).decisions[0].selectedTargetIds, ['n1'])
  item.steps[0].branchDecision.mode = 'all-match'
  const routing = resolveScenarioBranchRoutes(item.steps, matches)
  assert.deepEqual(routing.decisions[0].selectedTargetIds, ['n1', 'n2'])
  assert.deepEqual(routing.decisions[0].selectedBranchIndices, [0, 1])
  const report = run(item, { ...createScenarioSimulationRequest(item), matchedBranchKeys: matches })
  assert.deepEqual(report.nodes.map(n => n.status), ['completed', 'completed', 'completed'])
  assert.equal(evaluateScenarioTrialForSubmit({ ...item, testReport: report, testRequest: report.request }, catalog).ok, true)
})

test('all-match default is fallback only, not an additional matching path', () => {
  const item = make('default')
  item.steps[0].branchDecision.mode = 'all-match'
  Object.assign(item.steps[0].branchDecision.branches[1], { isDefault: true, condition: '' })
  assert.deepEqual(resolveScenarioBranchRoutes(item.steps, [key('n0', 'n1'), key('n0', 'n2')]).decisions[0].selectedTargetIds, ['n1'])
  assert.deepEqual(resolveScenarioBranchRoutes(item.steps, []).decisions[0].selectedTargetIds, ['n2'])
  assert.deepEqual(resolveScenarioBranchRoutes(item.steps, [key('n0', 'n1')], [], ['n0']).decisions[0].selectedTargetIds, ['n2'])
})

test('all-match unknown ask and fail never infer a path from checked matches', () => {
  for (const handling of ['ask', 'fail']) {
    const item = make(handling)
    item.steps[0].branchDecision.mode = 'all-match'
    const routing = resolveScenarioBranchRoutes(item.steps, [key('n0', 'n1'), key('n0', 'n2')], [], ['n0'])
    assert.equal(routing.ok, false)
    assert.deepEqual(routing.decisions[0].selectedTargetIds, [])
    assert.deepEqual(routing.activeEdges, [])
  }
})

test('all-match failed branch blocks its descendants while independent selected branch completes', () => {
  const item = make('ask')
  item.steps[0].branchDecision.mode = 'all-match'
  item.steps[1].expectedOutput = ''
  item.steps.push(createPinnedScenarioStep(catalog[2], { id: 'n3', predecessorIds: ['n1'], task: '为认证分支给出建议', expectedOutput: '建议' }))
  const report = run(item, { ...createScenarioSimulationRequest(item), matchedBranchKeys: [key('n0', 'n1'), key('n0', 'n2')], mockDataMode: 'mixed-feedback' })
  assert.equal(report.nodes.find(n => n.id === 'n1').status, 'blocked')
  assert.equal(report.nodes.find(n => n.id === 'n2').status, 'completed')
  assert.equal(report.nodes.find(n => n.id === 'n3').status, 'blocked')
  assert.equal(evaluateScenarioTrialForSubmit({ ...item, testReport: report, testRequest: report.request }, catalog).ok, false)
})
