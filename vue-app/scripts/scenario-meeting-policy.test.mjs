import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { createServer } from 'vite'
import { createPinia, setActivePinia } from 'pinia'
import * as domain from '../src/domain/scenarioSkillPackages.js'
import { getScenarioNodeContract } from '../src/domain/scenarioNodeContracts.js'
import { getScenarioApplicationPackage, evaluateScenarioApplicationEligibility } from '../src/domain/scenarioPackageApplication.js'
import { createScenarioSimulationRequest, runScenarioSimulation } from '../src/domain/scenarioPackageTesting.js'

const oldStorage = globalThis.localStorage
const storage = new Map()
globalThis.localStorage = { getItem(key) { return storage.get(key) ?? null }, setItem(key, value) { storage.set(key, String(value)) }, removeItem(key) { storage.delete(key) } }
const server = await createServer({ root: new URL('..', import.meta.url).pathname, logLevel: 'silent', server: { middlewareMode: true } })
const [{ useScenarioSkillPackagesStore }, { useSkillHubStore }] = await Promise.all([
  server.ssrLoadModule('/src/stores/scenarioSkillPackages.ts'), server.ssrLoadModule('/src/stores/skillHub.ts')
])
after(async () => { await server.close(); if (oldStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = oldStorage })
const owner = { id: 'meeting-owner', permissions: ['*'] }
const reviewer = { id: 'meeting-reviewer', permissions: ['scenario-package:review'] }
const copy = value => JSON.parse(JSON.stringify(value))
function fixture() {
  storage.clear()
  setActivePinia(createPinia())
  const store = useScenarioSkillPackagesStore()
  const hub = useSkillHubStore()
  const skills = ['employee-certification-insight', 'workplace-segment-operations'].map(id => store.selectableSkills.find(skill => skill.id === id))
  const steps = skills.map((skill, index) => domain.createPinnedScenarioStep(skill, { id: `node-${index}`, task: `分析当前授权范围的${skill.name}`, predecessorIds: index ? ['node-0'] : [] }))
  const draft = { id: 'meeting-package', ownerId: owner.id, name: '会议规则验证', englishName: 'meeting-policy', description: '', targetAudience: '', steps }
  return { store, hub, skills, draft }
}
function tested(draft, store) {
  const testRequest = { input: '检查配置范围', expectedOutput: '', activeOptionalStepIds: [], confirmedStepIds: [], approvedStepIds: [], sampleOutputs: Object.fromEntries(draft.steps.map(step => [step.id, `${step.id}结果`])) }
  return { ...draft, testRequest, testReport: runScenarioSimulation(draft, store.selectableSkills, testRequest, owner) }
}
function published() {
  const f = fixture()
  f.store.submitDraft(tested(f.draft, f.store), owner)
  f.item = f.store.approvePackage(f.draft.id, reviewer)
  return f
}

test('new nodes cannot silently inherit a Skill description as their task, including legacy missing tasks', () => {
  const { skills } = fixture()
  assert.equal(domain.createPinnedScenarioStep(skills[0]).task, '')
  assert.equal(getScenarioNodeContract({ name: '认证查询' }).task, '')
})

test('all configured node tasks are mandatory, even when their conditional branch is not selected', () => {
  const { draft } = fixture()
  draft.steps[1] = { ...draft.steps[1], task: '', kind: 'conditional', required: false, condition: '需要经营分析时' }
  const evaluation = domain.evaluatePackageForPublish(draft, owner)
  assert.equal(evaluation.ok, false)
  assert.match(evaluation.reasons.join('；'), /本节点任务/)
})

test('scope validation preserves legacy join edges but rejects execution and ordinary fan-out', () => {
  const { draft, skills } = fixture()
  const original = [...draft.steps, domain.createPinnedScenarioStep(skills[0], { id: 'node-2', task: '另一条认证处理', predecessorIds: ['node-0'] }), domain.createPinnedScenarioStep(skills[1], { id: 'node-3', task: '汇合处理', predecessorIds: ['node-1', 'node-2'] })]
  const before = copy(original)
  const evaluation = domain.evaluatePackageForPublish({ ...draft, steps: original }, owner)
  assert.equal(evaluation.ok, false)
  assert.match(evaluation.reasons.join('；'), /汇合/)
  assert.match(evaluation.reasons.join('；'), /分支决策/)
  assert.deepEqual(copy(original), before)
})

test('a decision may route to independent instances of the same Skill while the package retains its minimum scope', () => {
  const { draft, skills } = fixture()
  draft.steps.push(domain.createPinnedScenarioStep(skills[1], { id: 'node-2', task: '按另一情况分析经营', predecessorIds: ['node-0'] }))
  draft.steps[0].branchDecision = { mode: 'first-match', branches: [{ targetId: 'node-1', condition: '情况一' }, { targetId: 'node-2', condition: '情况二' }] }
  assert.equal(domain.evaluatePackageForPublish(draft, owner).ok, true)
  assert.equal(domain.resolveScenarioChain(draft.steps).ok, true)
})

test('only an actually published Skill version triggers maintenance; draft changes and business descriptions do not', () => {
  const { store, hub, item } = published()
  const skill = hub.items.find(skill => skill.name === item.steps[0].skillId)
  skill.version = 'v8.0.0'; skill.editVersion = 'v8.0.0'; skill.editStatus = 'review'; skill.workflowStatus = 'review'; skill.desc = '普通业务数据或未发布说明变化'
  assert.equal(store.findPackage(item.id).health.status, 'healthy')
  assert.equal(store.prepareRunPlan(item.id, owner).status, 'ready')
})

test('Skill publication blocks the old package until latest-version maintenance, trial and approval complete', () => {
  const { store, hub, item } = published()
  const old = copy(item)
  const skill = hub.items.find(skill => skill.name === item.steps[0].skillId)
  skill.online = 'v8.0.0'
  const changed = store.findPackage(item.id)
  assert.equal(changed.health.status, 'upgrade_required')
  assert.equal(store.prepareRunPlan(item.id, owner).status, 'blocked')
  assert.equal(store.applicationEligibility(item.id, owner).ok, false)
  const edit = store.editableDraft(item.id, owner)
  assert.equal(edit.steps[0].pinnedVersion, 'v8.0.0')
  assert.equal(edit.steps[0].currentPublishedVersion, 'v8.0.0')
  assert.equal(edit.steps[0].task, old.steps[0].task)
  assert.deepEqual(edit.steps.map(step => step.id), ['node-0', 'node-1'])
  assert.equal(store.findPackage(item.id).publishedSnapshot.steps[0].pinnedVersion, old.steps[0].pinnedVersion)
  assert.throws(() => store.submitDraft(edit, owner), /试运行/)
  store.submitDraft(tested(edit, store), owner)
  assert.equal(store.prepareRunPlan(item.id, owner).status, 'blocked')
  store.approvePackage(item.id, reviewer)
  assert.equal(store.findPackage(item.id).health.status, 'healthy')
  assert.equal(store.prepareRunPlan(item.id, owner).status, 'ready')
})

test('maintenance approval never silently enables a manually disabled package', () => {
  const { store, hub, item } = published()
  store.disablePackage(item.id, reviewer)
  hub.items.find(skill => skill.name === item.steps[0].skillId).online = 'v8.0.0'
  const edit = store.editableDraft(item.id, owner)
  store.submitDraft(tested(edit, store), owner)
  const approved = store.approvePackage(item.id, reviewer)
  assert.equal(approved.onlineStatus, 'disabled')
  assert.equal(store.prepareRunPlan(item.id, owner).status, 'blocked')
})

test('business entry explicitly selects only the approved snapshot during revision editing', () => {
  const { store, item } = published()
  const edit = store.editableDraft(item.id, owner)
  edit.steps[0].task = '尚未审核的修订任务'
  const draft = store.saveDraft(edit, owner)
  assert.equal(getScenarioApplicationPackage(draft).versionSource, 'current_revision')
  const business = getScenarioApplicationPackage(draft, { preferPublished: true })
  assert.equal(business.versionSource, 'approved_release')
  assert.equal(business.steps[0].task, item.steps[0].task)
  assert.equal(store.applicationPackage(item.id, { preferPublished: true }).versionSource, 'approved_release')
})

test('business entry cannot apply an unpublished draft even though governance POC can preview it', () => {
  const { draft } = fixture()
  draft.status = 'draft'
  assert.equal(evaluateScenarioApplicationEligibility(draft, owner).ok, true)
  assert.equal(evaluateScenarioApplicationEligibility(draft, owner, { preferPublished: true }).ok, false)
})

test('blank optional input uses configured tasks and its successful trace remains valid for submission', () => {
  const { draft, store } = fixture()
  const candidate = tested(draft, store)
  candidate.testRequest.input = ''
  candidate.testReport = runScenarioSimulation(candidate, store.selectableSkills, candidate.testRequest, owner)
  assert.match(candidate.testReport.nodes[0].inputs[0].value, /场景：会议规则验证/)
  assert.equal(domain.evaluateScenarioTrialForSubmit(candidate, store.selectableSkills).ok, true)
  assert.equal(store.submitDraft(candidate, owner).status, 'review')
})

test('publishing another Skill version after trial invalidates approval without overwriting the queued record', () => {
  const { draft, store, hub } = fixture()
  const pending = store.submitDraft(tested(draft, store), owner)
  hub.items.find(skill => skill.name === draft.steps[0].skillId).online = 'v8.0.0'
  assert.throws(() => store.approvePackage(draft.id, reviewer), /新版本|维护|试运行/)
  assert.equal(store.findPackage(draft.id).status, 'review')
  assert.equal(store.findPackage(draft.id).updatedAt, pending.updatedAt)
})

test('changing unresolved-decision policy or current unknown inputs invalidates prior trial evidence', () => {
  const { draft, store, skills } = fixture()
  draft.steps.push(domain.createPinnedScenarioStep(skills[1], { id: 'node-2', task: '另一情况分析', predecessorIds: ['node-0'] }))
  draft.steps[0].branchDecision = { mode: 'first-match', unknownHandling: 'ask', branches: [{ targetId: 'node-1', condition: '情况一' }, { targetId: 'node-2', condition: '', isDefault: true }] }
  const request = { ...tested(draft, store).testRequest, matchedBranchKeys: [JSON.stringify(['node-0', 'node-1'])] }
  const original = domain.getScenarioTestFingerprint(draft, store.selectableSkills, request)
  draft.steps[0].branchDecision.unknownHandling = 'default'
  assert.notEqual(domain.getScenarioTestFingerprint(draft, store.selectableSkills, request), original)
  assert.notEqual(domain.getScenarioTestFingerprint(draft, store.selectableSkills, { ...request, unknownDecisionIds: ['node-0'] }), domain.getScenarioTestFingerprint(draft, store.selectableSkills, request))
})

test('legacy unsupported connections remain saved for repair but never acquire execution permission', () => {
  const { draft, store, skills } = fixture()
  draft.steps.push(domain.createPinnedScenarioStep(skills[0], { id: 'node-2', task: '历史多出线任务', predecessorIds: ['node-0'] }))
  const before = draft.steps.map(step => [...step.predecessorIds])
  const saved = store.saveDraft(draft, owner)
  assert.deepEqual(saved.steps.map(step => step.predecessorIds), before)
  assert.equal(store.applicationEligibility(draft.id, owner).ok, false)
  assert.throws(() => store.submitDraft(tested(store.editableDraft(draft.id, owner), store), owner), /分支决策/)
})

test('real-store edited decision seed keeps its report current through JSON clone and blank optional input', () => {
  const { store } = fixture()
  const admin = { id: 'admin', permissions: ['*'] }
  const draft = store.editableDraft('seed-scenario-decision-branches', admin)
  const request = {
    ...createScenarioSimulationRequest(draft), input: '', mockDataMode: 'mixed-feedback',
    unknownDecisionIds: [], approvedStepIds: [], confirmedStepIds: [], sampleOutputs: {}
  }
  const skills = store.selectableSkills.filter(skill => skill.onlineStatus === 'published')
  const report = store.simulateDraft(copy(draft), copy(request), copy(admin))
  assert.equal(domain.isScenarioSimulationCurrent(report, draft, skills, request), true)
  const retryRequest = { ...request, mockDataPhase: 'retry' }
  const retry = store.simulateDraft(copy(draft), copy(retryRequest), copy(admin))
  assert.equal(domain.isScenarioSimulationCurrent(retry, draft, skills, retryRequest), true)
  assert.equal(domain.evaluateScenarioTrialForSubmit({ ...draft, testRequest: retryRequest, testReport: retry }, skills).ok, true)
})
