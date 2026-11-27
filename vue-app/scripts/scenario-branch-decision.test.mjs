import assert from 'node:assert/strict'
import test from 'node:test'
import * as domain from '../src/domain/scenarioSkillPackages.js'
import { getScenarioBranchKey as key, getScenarioBranchDecisionReasons, resolveScenarioBranchRoutes } from '../src/domain/scenarioBranchDecision.js'
import { createScenarioSimulationRequest, runScenarioSimulation } from '../src/domain/scenarioPackageTesting.js'
import { buildScenarioRunPlan } from '../src/domain/scenarioRunPlan.js'
import { evaluateScenarioApplicationEligibility, runScenarioApplicationPreview } from '../src/domain/scenarioPackageApplication.js'

const at = '2026-11-20T08:00:00.000Z'
const catalog = [
  ['product-knowledge', 'v1.0.7'], ['employee-certification-insight', 'v1.0.0'],
  ['voucher-recommend', 'v0.1.3'], ['gmv-daily-summary', 'v1.2.0'], ['weather-query', 'v1.0.0']
].map(([id, version]) => ({ id, name: id, menu: id, version, online: version, status: 'published', onlineStatus: 'published', permissions: { menu: [`menu:${id}`], skill: [`skill:${id}`], data: [`data:${id}`], action: [`action:${id}`] } }))
const actor = { id: 'owner', permissions: ['*'] }
const caller = { id: 'operator', permissions: ['*'] }
const step = (id, predecessors) => domain.createPinnedScenarioStep(catalog['abcde'.indexOf(id)], { id, predecessorIds: predecessors, task: `处理 ${id}`, expectedOutput: `结果 ${id}` })
const decision = targets => ({ mode: 'first-match', branches: targets.map(targetId => ({ targetId, condition: `符合${targetId}` })) })
const diamond = () => {
  const steps = [step('a', []), step('b', ['a']), step('c', ['a']), step('d', ['b'])]
  steps[0].branchDecision = decision(['b', 'c'])
  return steps
}
const draft = (steps = diamond()) => ({ id: 'decision', name: '分支决策', englishName: 'branch-decision', description: '', targetAudience: '', ownerId: actor.id, steps })
const published = steps => ({ ...draft(steps), status: 'published', version: 'v1.0.0', auditEvents: [{ type: 'approved', actorId: 'reviewer', at }, { type: 'published', actorId: 'reviewer', at }] })
const requestFor = (item, matches) => ({ ...createScenarioSimulationRequest(item), ...(matches === undefined ? {} : { matchedBranchKeys: matches }), sampleOutputs: { a: '入口输出', b: '分支B输出', c: '分支C输出', d: '汇总输出', e: '末端输出' } })
const run = (item, matches) => runScenarioSimulation(item, catalog, requestFor(item, matches), actor, at)
const status = report => report.nodes.map(node => [node.id, node.status])
const seal = (item, report) => ({ ...item, testRequest: report.request, testReport: report })

test('several matching conditions choose only the first ordered branch and its own descendant', () => {
  const item = draft()
  const report = run(item, [key('a', 'c'), key('a', 'b')])
  assert.deepEqual(status(report), [['a', 'completed'], ['b', 'completed'], ['c', 'skipped'], ['d', 'completed']])
  assert.deepEqual(report.nodes[3].inputs.filter(input => input.source === 'upstream').map(input => input.nodeId), ['a', 'b'])
  assert.deepEqual(report.nodes[0].downstream.map(edge => [edge.nodeId, edge.status, edge.sentValue, edge.receivedValue]), [['b', 'received', '入口输出', '入口输出'], ['c', 'skipped', '', '']])
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, report), catalog).ok, true)
})

test('configured order controls first match, not the order of match keys or canvas coordinates', () => {
  const item = draft()
  item.steps[0].branchDecision.branches.reverse()
  item.steps[1].position = { x: 1, y: 1 }
  const report = run(item, [key('a', 'b'), key('a', 'c')])
  assert.deepEqual(status(report), [['a', 'completed'], ['b', 'skipped'], ['c', 'completed'], ['d', 'skipped']])
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, report), catalog).ok, true)
})

test('no matched branch stops its descendants; explicit last default restores just its path', () => {
  const item = draft()
  let report = run(item, [])
  assert.deepEqual(status(report), [['a', 'completed'], ['b', 'skipped'], ['c', 'skipped'], ['d', 'skipped']])
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, report), catalog).ok, true)
  Object.assign(item.steps[0].branchDecision.branches[1], { condition: '', isDefault: true })
  report = run(item, [])
  assert.deepEqual(status(report), [['a', 'completed'], ['b', 'skipped'], ['c', 'completed'], ['d', 'skipped']])
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, report), catalog).ok, true)
})

test('first trial explicitly preselects one mock condition while cleared matches stay cleared', () => {
  const item = draft()
  assert.deepEqual(createScenarioSimulationRequest(item).matchedBranchKeys, [key('a', 'b')])
  assert.equal(run(item).nodes[1].status, 'completed')
  assert.equal(run(item, []).nodes[1].status, 'skipped')
})

for (const [label, update] of [
  ['empty condition', d => { d.branches[0].condition = '' }],
  ['invalid target', d => { d.branches[0].targetId = 'missing' }],
  ['duplicate target', d => { d.branches[1].targetId = 'b' }],
  ['missing outgoing edge', d => { d.branches.pop() }],
  ['default not last', d => { d.branches[0].isDefault = true }],
  ['two defaults', d => { d.branches.forEach(branch => { branch.isDefault = true }) }],
  ['unknown mode', d => { d.mode = 'random-match' }]
]) {
  test(`${label} cannot run or become a ready runtime`, () => {
    const item = draft()
    update(item.steps[0].branchDecision)
    assert.ok(getScenarioBranchDecisionReasons(item.steps).length)
    assert.equal(run(item).status, 'blocked')
    assert.equal(domain.evaluateRuntimeAccess(published(item.steps), caller, [], [], { matchedBranchKeys: [key('a', 'b')] }).status, 'blocked')
  })
}

test('unselected paths propagate through nested decisions without reaching their descendants', () => {
  const steps = [...diamond(), step('e', ['b'])]
  steps[1].branchDecision = decision(['d', 'e'])
  const routes = resolveScenarioBranchRoutes(steps, [key('a', 'c'), key('b', 'e')])
  assert.deepEqual(routes.activeStepIds, ['a', 'c'])
  assert.deepEqual(routes.routedOutStepIds, ['b', 'd', 'e'])
  assert.equal(routes.decisions.find(item => item.sourceId === 'b').selectedTargetId, null)
  const item = draft(steps)
  const report = run(item, [key('a', 'b'), key('b', 'e')])
  assert.deepEqual(status(report), [['a', 'completed'], ['b', 'completed'], ['c', 'skipped'], ['d', 'skipped'], ['e', 'completed']])
  assert.deepEqual(report.nodes[4].inputs.filter(input => input.source === 'upstream').map(input => input.nodeId), ['a', 'b'])
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, report), catalog).ok, true)
})

test('runtime, run plan and application share the selected path and check its actual Skill permissions', () => {
  const item = published(diamond())
  const permissionKeys = [catalog[0], catalog[1], catalog[3]].flatMap(skill => Object.values(skill.permissions).flat())
  const limited = { id: 'operator', permissions: ['scenario-package:decision:use', ...permissionKeys] }
  const first = [key('a', 'b'), key('a', 'c')]
  const second = [key('a', 'c')]
  const access = domain.evaluateRuntimeAccess(item, limited, [], [], { matchedBranchKeys: first })
  assert.equal(access.status, 'ready')
  assert.deepEqual(access.effectiveSteps.map(step => step.id), ['a', 'b', 'd'])
  assert.deepEqual(access.skippedSteps.map(step => step.id), ['c'])
  assert.equal(domain.evaluateRuntimeAccess(item, limited, [], [], { matchedBranchKeys: second }).status, 'blocked')
  const plan = buildScenarioRunPlan(item, limited, { input: '模拟任务', matchedBranchKeys: first })
  assert.deepEqual(plan.steps.map(step => step.id), ['a', 'b', 'd'])
  assert.deepEqual(plan.steps[2].inputSources.filter(input => input.kind === 'upstream').map(input => input.nodeId), ['a', 'b'])
  for (const status of ['published', 'draft']) {
    const target = { ...item, status }
    assert.equal(runScenarioApplicationPreview(target, limited, { matchedBranchKeys: first }, at, catalog).status, 'completed')
    assert.equal(runScenarioApplicationPreview(target, limited, { matchedBranchKeys: second }, at, catalog).status, 'blocked')
  }
  item.steps[2].dependencyState = 'unavailable'
  assert.equal(domain.evaluateRuntimeAccess(item, limited, [], [], { matchedBranchKeys: first }).status, 'blocked', 'declared unavailable dependencies still pause the whole package')
})

test('condition/order changes invalidate trials while moving only the diamond does not', () => {
  const item = draft()
  const report = run(item)
  item.steps[0].branchDecision.position = { x: 600, y: 300 }
  assert.equal(domain.isScenarioSimulationCurrent(report, item, catalog, report.request), true)
  item.steps[0].branchDecision.branches[0].condition = '条件已修改'
  assert.equal(domain.isScenarioSimulationCurrent(report, item, catalog, report.request), false)
  item.steps[0].branchDecision.branches[0].condition = '符合b'
  item.steps[0].branchDecision.branches.reverse()
  assert.equal(domain.isScenarioSimulationCurrent(report, item, catalog, report.request), false)
})

test('old no-decision reports keep their fingerprint even if UI supplies an empty selection', () => {
  const item = draft()
  delete item.steps[0].branchDecision
  const request = requestFor(item)
  const prior = domain.getScenarioTestFingerprint(item, catalog, request)
  assert.equal(domain.getScenarioTestFingerprint(item, catalog, { ...request, matchedBranchKeys: [] }), prior)
})

test('forging an unselected branch completion or its transfer is rejected by submit verification', () => {
  const item = draft()
  const report = run(item)
  const forged = structuredClone(report)
  forged.nodes[2].status = 'completed'
  forged.nodes[2].output = '伪造反馈'
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, forged), catalog).ok, false)
  const forgedTransfer = structuredClone(report)
  forgedTransfer.nodes[0].downstream[1].status = 'received'
  forgedTransfer.nodes[0].downstream[1].receivedValue = '入口输出'
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, forgedTransfer), catalog).ok, false)
})

test('resolved and rebuilt decision snapshots are detached from edited branches and positions', () => {
  const item = draft()
  item.steps[0].branchDecision.position = { x: 300, y: 70 }
  const resolved = domain.resolveScenarioChain(item.steps).steps
  const rebuilt = domain.rebuildDraftFromCatalog(item, catalog).draft.steps
  resolved[0].branchDecision.branches[0].condition = '错误修改'
  rebuilt[0].branchDecision.position.x = 999
  assert.equal(item.steps[0].branchDecision.branches[0].condition, '符合b')
  assert.equal(item.steps[0].branchDecision.position.x, 300)
})

test('failed selected branch never falls through into a later matching branch', () => {
  const item = draft()
  item.steps[1].requiresApproval = true
  const report = run(item, [key('a', 'b'), key('a', 'c')])
  assert.deepEqual(status(report), [['a', 'completed'], ['b', 'blocked'], ['c', 'skipped'], ['d', 'blocked']])
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, report), catalog).ok, false)
})

test('mixed feedback targets the selected path and retry succeeds without reactivating the rejected branch', () => {
  const item = draft()
  item.steps[2].expectedOutput = ''
  item.steps[3].predecessorIds = ['c']
  const request = { ...createScenarioSimulationRequest(item), matchedBranchKeys: [key('a', 'c')], mockDataMode: 'mixed-feedback' }
  const first = runScenarioSimulation(item, catalog, request, actor, at)
  assert.deepEqual(status(first), [['a', 'completed'], ['b', 'skipped'], ['c', 'blocked'], ['d', 'blocked']])
  const retry = runScenarioSimulation(item, catalog, { ...request, mockDataPhase: 'retry' }, actor, at)
  assert.deepEqual(status(retry), [['a', 'completed'], ['b', 'skipped'], ['c', 'completed'], ['d', 'completed']])
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, retry), catalog).ok, true)
})

test('draft, submission, approved release and edited revision preserve independent decision snapshots', () => {
  const item = draft()
  item.steps[0].branchDecision.position = { x: 300, y: 20 }
  const report = run(item)
  const submitted = domain.submitScenarioPackage(seal(item, report), actor, at, catalog)
  const released = domain.publishScenarioPackage(submitted, { id: 'reviewer', permissions: ['scenario-package:review'] }, at, catalog)
  const editable = domain.editableScenarioPackageDraft(released, actor)
  const saved = domain.saveScenarioPackageDraft(editable, actor, '2026-11-20T09:00:00Z', released)
  assert.deepEqual(saved.steps[0].branchDecision, item.steps[0].branchDecision)
  assert.deepEqual(saved.publishedSnapshot.steps[0].branchDecision, item.steps[0].branchDecision)
  saved.steps[0].branchDecision.branches[0].condition = '修订后的条件'
  saved.steps[0].branchDecision.position.x = 800
  assert.equal(saved.publishedSnapshot.steps[0].branchDecision.branches[0].condition, '符合b')
  assert.equal(released.steps[0].branchDecision.position.x, 300)
  assert.equal(submitted.steps[0].branchDecision.branches[0].condition, '符合b')
  assert.deepEqual(released.testRequest.matchedBranchKeys, [key('a', 'b')])
})


test('entry permits choosing an authorized branch even when the unselected default lacks permissions', () => {
  const item = published(diamond())
  Object.assign(item.steps[0].branchDecision.branches[1], { condition: '', isDefault: true })
  const permissionKeys = [catalog[0], catalog[1], catalog[3]].flatMap(skill => Object.values(skill.permissions).flat())
  const limited = { id: 'operator', permissions: ['scenario-package:decision:use', ...permissionKeys] }
  assert.equal(evaluateScenarioApplicationEligibility(item, limited).ok, true)
  assert.equal(runScenarioApplicationPreview(item, limited, { matchedBranchKeys: [key('a', 'b')] }, at, catalog).status, 'completed')
  assert.equal(runScenarioApplicationPreview(item, limited, { matchedBranchKeys: [] }, at, catalog).status, 'blocked', 'choosing the default still requires its permissions')
  item.steps[2].requiresApproval = true
  assert.equal(evaluateScenarioApplicationEligibility(item, limited).ok, true, 'inactive default evidence does not prevent choosing a different branch')
  assert.equal(runScenarioApplicationPreview(item, caller, { matchedBranchKeys: [] }, at, catalog).status, 'blocked', 'entry never grants missing default approval evidence')
  const withoutRoot = { ...limited, permissions: limited.permissions.filter(permission => !permission.includes(catalog[0].id)) }
  assert.equal(evaluateScenarioApplicationEligibility(item, withoutRoot).ok, false)
  assert.equal(evaluateScenarioApplicationEligibility(item, { ...limited, permissions: permissionKeys }).ok, false)
  assert.equal(evaluateScenarioApplicationEligibility({ ...item, auditEvents: [] }, limited).ok, false)
  assert.equal(evaluateScenarioApplicationEligibility({ ...item, status: 'disabled' }, limited).ok, false)
  const unavailable = structuredClone(item)
  unavailable.steps[2].dependencyState = 'unavailable'
  assert.equal(evaluateScenarioApplicationEligibility(unavailable, limited).ok, false)
  const malformed = structuredClone(item)
  malformed.steps[0].branchDecision.branches[0].condition = ''
  assert.equal(evaluateScenarioApplicationEligibility(malformed, limited).ok, false)
})

test('a shared join with an unconditional incoming route is not deferred by branch selection', () => {
  const steps = [step('a', []), step('b', ['a']), step('c', ['b']), step('e', ['b']), step('d', ['a', 'c', 'e'])]
  steps[1].branchDecision = { mode: 'first-match', branches: [{ targetId: 'c', condition: '常规路径' }, { targetId: 'e', condition: '', isDefault: true }] }
  const permissions = catalog.filter(skill => skill.id !== catalog[3].id).flatMap(skill => Object.values(skill.permissions).flat())
  const limited = { id: 'operator', permissions: ['scenario-package:decision:use', ...permissions] }
  assert.equal(evaluateScenarioApplicationEligibility(published(steps), limited).ok, false, 'unavoidable join permissions remain an entry boundary')
})

test('empty unknown selections preserve old decision fingerprints, while actual unknown evidence changes them', () => {
  const item = draft()
  const request = requestFor(item, [key('a', 'b')])
  delete request.unknownDecisionIds
  const fingerprint = domain.getScenarioTestFingerprint(item, catalog, request)
  assert.equal(domain.getScenarioTestFingerprint(item, catalog, { ...request, unknownDecisionIds: [] }), fingerprint)
  assert.notEqual(domain.getScenarioTestFingerprint(item, catalog, { ...request, unknownDecisionIds: ['a'] }), fingerprint)
})

test('switching the decision match mode invalidates trial evidence even when its conditions are unchanged', () => {
  const item = draft()
  const request = requestFor(item, [key('a', 'b'), key('a', 'c')])
  const firstFingerprint = domain.getScenarioTestFingerprint(item, catalog, request)
  item.steps[0].branchDecision.mode = 'all-match'
  assert.notEqual(domain.getScenarioTestFingerprint(item, catalog, request), firstFingerprint)
})

test('all-match executes each matching branch and checks every selected path before application', () => {
  const item = draft()
  item.steps[0].branchDecision.mode = 'all-match'
  const matches = [key('a', 'b'), key('a', 'c')]
  const report = run(item, matches)
  assert.deepEqual(status(report), [['a', 'completed'], ['b', 'completed'], ['c', 'completed'], ['d', 'completed']])
  assert.equal(domain.evaluateScenarioTrialForSubmit(seal(item, report), catalog).ok, true)
  const released = published(item.steps)
  assert.equal(runScenarioApplicationPreview(released, caller, { matchedBranchKeys: matches }, at, catalog).status, 'completed')
  const permissions = [catalog[0], catalog[1], catalog[3]].flatMap(skill => Object.values(skill.permissions).flat())
  const limited = { id: 'operator', permissions: ['scenario-package:decision:use', ...permissions] }
  assert.equal(runScenarioApplicationPreview(released, limited, { matchedBranchKeys: [key('a', 'b')] }, at, catalog).status, 'completed')
  const blocked = runScenarioApplicationPreview(released, limited, { matchedBranchKeys: matches }, at, catalog)
  assert.equal(blocked.status, 'blocked')
  assert.ok(blocked.nodes.every(node => node.output === ''), 'all selected permissions are checked before any output')
})
