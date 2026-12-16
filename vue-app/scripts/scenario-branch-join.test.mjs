import assert from 'node:assert/strict'
import test from 'node:test'
import * as domain from '../src/domain/scenarioSkillPackages.js'
import { getScenarioNodeInputs } from '../src/domain/scenarioNodeContracts.js'
import { createScenarioSimulationRequest, runScenarioSimulation } from '../src/domain/scenarioPackageTesting.js'
import { buildScenarioRunPlan } from '../src/domain/scenarioRunPlan.js'
import { runScenarioApplicationPreview } from '../src/domain/scenarioPackageApplication.js'
import { scenarioPmActor } from './helpers/scenarioActors.mjs'

const at = '2026-11-10T08:00:00.000Z'
const catalog = [
  ['product-knowledge', 'v1.0.7'], ['employee-certification-insight', 'v1.0.0'],
  ['voucher-recommend', 'v0.1.3'], ['gmv-daily-summary', 'v1.2.0'], ['weather-query', 'v1.0.0']
].map(([id, version]) => ({ id, name: id, menu: id, version, online: version, status: 'published', onlineStatus: 'published', permissions: { menu: [`menu:${id}`], skill: [`skill:${id}`], data: [`data:${id}`], action: [`action:${id}`] } }))
const actor = scenarioPmActor('owner', catalog, ['branches'])
const reviewer = { id: 'reviewer', permissions: ['scenario-package:review'] }
const step = (id, predecessors, overrides = {}) => domain.createPinnedScenarioStep(catalog['abcde'.indexOf(id)], { id, predecessorIds: predecessors, task: `处理 ${id}`, expectedOutput: `结果 ${id}`, ...overrides })
const diamond = () => [step('a', []), step('b', ['a']), step('c', ['a']), step('d', ['b', 'c'])]
const draft = steps => ({ id: 'branches', name: '并行分支汇合', description: '分别分析后汇总结果', englishName: 'test-scenario-package', targetAudience: '运营', ownerId: actor.id, steps })
const published = steps => ({ ...draft(steps), status: 'published', version: 'v1.0.0', auditEvents: [{ type: 'approved', actorId: reviewer.id, at }, { type: 'published', actorId: reviewer.id, at }] })
const requestFor = item => ({ ...createScenarioSimulationRequest(item), sampleOutputs: { a: '入口输出', b: '分支 B 输出', c: '分支 C 输出', d: '汇总输出', e: '末端输出' } })
const run = (item, request = requestFor(item)) => runScenarioSimulation(item, catalog, request, actor, at)
const ids = steps => steps.map(node => node.id)
const upstream = node => node.inputs.filter(input => input.source === 'upstream').map(({ nodeId, value }) => [nodeId, value])


// Historical graph topology stays inspectable. Unsupported execution is explicitly gated.
test('historical diamond is preserved and blocked before any output, submission or run plan', () => {
  const item = draft(diamond())
  const before = structuredClone(item)
  assert.equal(domain.resolveScenarioChain(item.steps).ok, true)
  assert.ok(domain.getScenarioWorkflowScopeReasons(item.steps).some(reason => /汇合/.test(reason)))
  const report = run(item)
  assert.equal(report.status, 'blocked')
  assert.ok(report.nodes.every(node => node.status === 'blocked' && !node.output))
  const tested = { ...item, testRequest: report.request, testReport: report }
  assert.equal(domain.evaluateScenarioTrialForSubmit(tested, catalog).ok, false)
  assert.throws(() => domain.submitScenarioPackage(tested, actor, at, catalog), /汇合/)
  assert.equal(buildScenarioRunPlan(published(item.steps), actor, {}).status, 'blocked')
  assert.deepEqual(item, before)
})

test('graph order is stable for ready siblings and independent of saved canvas coordinates', () => {
  const [a, b, c, d] = diamond()
  const steps = [d, c, a, b]
  const result = domain.resolveScenarioChain(steps)
  assert.equal(result.ok, true)
  assert.deepEqual(ids(result.steps), ['a', 'c', 'b', 'd'])
  assert.deepEqual(ids(steps), ['d', 'c', 'a', 'b'])
  assert.deepEqual(domain.getScenarioPredecessorIds(steps, 'd'), ['b', 'c'])
  assert.deepEqual(domain.getScenarioGraphEdges(steps), [
    { sourceId: 'b', targetId: 'd' }, { sourceId: 'c', targetId: 'd' },
    { sourceId: 'a', targetId: 'c' }, { sourceId: 'a', targetId: 'b' }
  ])
  assert.deepEqual(getScenarioNodeInputs(steps, 'd').filter(input => input.kind === 'upstream').map(input => input.nodeId), ['a', 'c', 'b'])
})


test('legacy direct fanout remains inspectable but only implicit single chains can execute', () => {
  const steps = diamond().slice(0, 3).map(({ predecessorIds, ...node }, index) => ({ ...node, predecessorId: index ? 'a' : null }))
  assert.equal(domain.resolveScenarioChain(steps).ok, true)
  assert.equal(run(draft(steps)).status, 'blocked')
  assert.ok(domain.getScenarioWorkflowScopeReasons(steps).some(reason => /分支决策/.test(reason)))
  const implicit = steps.map(({ predecessorId, ...node }) => node)
  assert.deepEqual(domain.getScenarioPredecessorIds(implicit, implicit[2]), ['b'])
  assert.deepEqual(upstream(run(draft(implicit)).nodes[2]), [['a', '入口输出'], ['b', '分支 B 输出']])
})

test('edge arrays override stale single-edge fields; equivalent single-chain reports remain valid', () => {
  const steps = diamond()
  steps[0].predecessorId = 'd'
  steps[2].predecessorId = 'b'
  assert.equal(domain.resolveScenarioChain(steps).ok, true)
  assert.deepEqual(domain.getScenarioPredecessorIds(steps, 'c'), ['a'])
  assert.equal(run(draft(steps)).status, 'blocked')
  const legacy = diamond().slice(0, 3).map(({ predecessorIds, ...node }, index) => ({ ...node, predecessorId: index ? 'abc'[index - 1] : null }))
  const item = draft(legacy)
  const request = requestFor(item)
  const report = run(item, request)
  item.steps = legacy.map(({ predecessorId, ...node }) => ({ ...node, predecessorIds: predecessorId ? [predecessorId] : [] }))
  assert.equal(domain.isScenarioSimulationCurrent(report, item, catalog, request), true)
  assert.equal(domain.evaluateScenarioTrialForSubmit({ ...item, testRequest: request, testReport: report }, catalog).ok, true)
})

for (const [name, update] of [
  ['duplicate edge', steps => { steps[3].predecessorIds = ['b', 'b', 'c'] }],
  ['self edge', steps => { steps[1].predecessorIds = ['b'] }],
  ['missing reference', steps => { steps[3].predecessorIds = ['b', 'missing'] }],
  ['cycle with an entry', steps => { steps[1].predecessorIds = ['a', 'd'] }],
  ['second disconnected entry', steps => { steps[2].predecessorIds = [] }],
  ['disconnected cycle', steps => { steps[1].predecessorIds = ['c']; steps[2].predecessorIds = ['b'] }],
  ['mixed implicit node', steps => { delete steps[2].predecessorIds }],
  ['non-array predecessors', steps => { steps[2].predecessorIds = 'a' }],
  ['invalid predecessor value', steps => { steps[2].predecessorIds = [7] }]
]) {
  test(`${name} is blocked at resolution, trial and runtime`, () => {
    const steps = diamond()
    update(steps)
    assert.equal(domain.resolveScenarioChain(steps).ok, false)
    assert.equal(run(draft(steps)).status, 'blocked')
    assert.equal(domain.evaluateRuntimeAccess(published(steps), actor).status, 'blocked')
  })
}


test('skipping a conditional ancestor cannot bypass the no-join policy', () => {
  const steps = diamond()
  Object.assign(steps[1], { kind: 'conditional', required: false, condition: '需要 B 时' })
  const item = draft(steps)
  for (const activeOptionalStepIds of [[], ['b']]) {
    const report = run(item, { ...requestFor(item), activeOptionalStepIds })
    assert.equal(report.status, 'blocked')
    assert.ok(report.nodes.every(node => !node.output))
    assert.equal(domain.evaluateRuntimeAccess(published(steps), actor, activeOptionalStepIds).status, 'blocked')
  }
})

test('both join-only and ordinary-fanout-only graphs independently block runtime', () => {
  const steps = diamond()
  steps[0].branchDecision = { mode: 'first-match', branches: [{ targetId: 'b', condition: '常规' }, { targetId: 'c', condition: '', isDefault: true }] }
  assert.equal(domain.getScenarioWorkflowScopeReasons(steps).length, 1, 'decision makes fanout valid but leaves the join invalid')
  assert.equal(domain.evaluateRuntimeAccess(published(steps), actor).status, 'blocked')
  steps[3].predecessorIds = ['b']
  assert.deepEqual(domain.getScenarioWorkflowScopeReasons(steps), [])
  delete steps[0].branchDecision
  assert.equal(domain.getScenarioWorkflowScopeReasons(steps).length, 1, 'removing join does not grant ordinary fanout')
  assert.equal(domain.evaluateRuntimeAccess(published(steps), actor).status, 'blocked')
})

test('changing a historical join edge invalidates evidence without silently repairing the rest', () => {
  const item = draft(diamond())
  const request = requestFor(item)
  const report = run(item, request)
  item.steps[3].predecessorIds = ['b']
  assert.equal(domain.isScenarioSimulationCurrent(report, item, catalog, request), false)
  assert.equal(run(item, request).status, 'blocked', 'ordinary fanout still requires a decision')
  item.steps[3].predecessorIds = ['a', 'b']
  assert.equal(domain.isScenarioSimulationCurrent(report, item, catalog, request), false)
  assert.deepEqual(item.steps[3].predecessorIds, ['a', 'b'])
})

test('an invalid cyclic branch exposes no fictional upstream inputs in the editable join', () => {
  const steps = diamond()
  steps[1].predecessorIds = ['a', 'd']
  assert.deepEqual(getScenarioNodeInputs(steps, 'd').filter(input => input.kind === 'upstream'), [])
  assert.equal(getScenarioNodeInputs(steps, 'd')[0].kind, 'run')
})


test('historical saved, rebuilt and resolved snapshots retain detached complete join edges', () => {
  const edges = ['b', 'c']
  const steps = diamond()
  steps[3] = step('d', edges)
  edges.push('a')
  assert.deepEqual(steps[3].predecessorIds, ['b', 'c'])
  const item = draft(steps)
  const saved = domain.saveScenarioPackageDraft(item, actor, at)
  for (const snapshot of [saved.steps, domain.rebuildDraftFromCatalog(item, catalog).draft.steps, domain.resolveScenarioChain(steps).steps]) {
    assert.deepEqual(snapshot.find(node => node.id === 'd').predecessorIds, ['b', 'c'])
    snapshot.find(node => node.id === 'd').predecessorIds.pop()
    assert.deepEqual(item.steps[3].predecessorIds, ['b', 'c'])
  }
})

test('retry phases cannot turn unsupported legacy joins into an executable plan', () => {
  const item = draft(diamond())
  const request = { ...createScenarioSimulationRequest(item), mockDataMode: 'mixed-feedback' }
  for (const mockDataPhase of [undefined, 'retry']) {
    const report = run(item, { ...request, mockDataPhase })
    assert.equal(report.status, 'blocked')
    assert.ok(report.nodes.every(node => !node.output))
    assert.equal(domain.evaluateScenarioTrialForSubmit({ ...item, testRequest: report.request, testReport: report }, catalog).ok, false)
  }
})

for (const status of ['published', 'draft']) {
  test(status + ' application rejects historical joins before output and leaves records unchanged', () => {
    const item = { ...published(diamond()), status }
    const before = structuredClone(item)
    const result = runScenarioApplicationPreview(item, actor, {}, at, catalog)
    assert.equal(result.status, 'blocked')
    assert.ok(result.nodes.every(node => !node.output))
    assert.deepEqual(item, before)
  })
}
