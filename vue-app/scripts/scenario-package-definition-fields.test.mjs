import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import * as domain from '../src/domain/scenarioSkillPackages.js'
import { runScenarioSimulation } from '../src/domain/scenarioPackageTesting.js'
import { readScenarioPackageState, writeScenarioPackageState } from '../src/services/scenarioPackageStorage.ts'
import { scenarioPmActor } from './helpers/scenarioActors.mjs'

const at = '2026-11-20T02:00:00.000Z'
const later = '2026-11-20T03:00:00.000Z'
const catalog = ['certification', 'operations'].map(id => ({
  id, name: id, menu: id, version: 'v1.0.0', online: 'v1.0.0', status: 'published', onlineStatus: 'published',
  description: '分析授权范围内的业务数据',
  permissions: { menu: [`menu:${id}`], skill: [`skill:${id}`], data: [`data:${id}`], action: [`action:${id}`] }
}))
const owner = scenarioPmActor('fields-owner', catalog, ['fields-package'])
const reviewer = { id: 'fields-reviewer', permissions: ['scenario-package:review'] }
const draftOf = () => ({
  id: 'fields-package', name: '字段规则验证', englishName: 'workplace-analysis', description: '', targetAudience: '', ownerId: owner.id,
  steps: catalog.map((skill, index) => domain.createPinnedScenarioStep(skill, { id: skill.id, task: skill.description, predecessorId: index ? catalog[index - 1].id : null }))
})
const requestOf = draft => ({
  input: '分析授权业务数据', expectedOutput: '', activeOptionalStepIds: [], confirmedStepIds: [], approvedStepIds: [],
  sampleOutputs: Object.fromEntries(draft.steps.map(step => [step.id, `${step.id} 的分析结果`]))
})
function withTrial(draft) {
  const testRequest = requestOf(draft)
  return { ...draft, testRequest, testReport: runScenarioSimulation(draft, catalog, testRequest, owner, at) }
}
function legacyReview() {
  const submitted = domain.submitScenarioPackage(withTrial({ ...draftOf(), description: '跨菜单数据分析', targetAudience: '运营人员' }), owner, at, catalog)
  delete submitted.englishName
  submitted.testReport.fingerprint = domain.getScenarioTestFingerprint(submitted, catalog, submitted.testRequest)
  return submitted
}
const previousStorage = globalThis.localStorage
let stored
globalThis.localStorage = { getItem: () => stored ?? null, setItem: (_key, value) => { stored = value } }
after(() => { if (previousStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = previousStorage })

test('optional audience and description pass authoring, trial, submission and independent approval', () => {
  const draft = draftOf()
  assert.equal(domain.evaluatePackageForPublish(draft, owner).ok, true)
  const tested = withTrial(draft)
  assert.notEqual(tested.testReport.status, 'blocked')
  const submitted = domain.submitScenarioPackage(tested, owner, at, catalog)
  const published = domain.publishScenarioPackage(submitted, reviewer, later, catalog)
  assert.equal(published.description, '')
  assert.equal(published.targetAudience, '')
  assert.equal(published.englishName, draft.englishName)
  assert.equal(published.publishedSnapshot.englishName, draft.englishName)
})

test('new submissions require a nonblank English name even when the field is absent or undefined', () => {
  const absent = draftOf()
  delete absent.englishName
  for (const draft of [absent, ...[undefined, null, '', '  ', 3].map(englishName => ({ ...draftOf(), englishName }))]) {
    const evaluation = domain.evaluatePackageForPublish(draft, owner)
    assert.ok(evaluation.reasons.includes('请填写英文名称'))
    assert.throws(() => domain.submitScenarioPackage(withTrial(draft), owner, at, catalog), /英文名称/)
  }
})

test('unfinished draft save keeps optional fields empty and requires English name only before resubmission', () => {
  const input = { ...draftOf(), englishName: '', steps: [] }
  const saved = domain.saveScenarioPackageDraft(input, owner, at)
  assert.equal(saved.englishName, '')
  const editing = domain.editableScenarioPackageDraft(saved, owner)
  assert.equal(editing.englishName, '')
  const completeChain = { ...editing, steps: draftOf().steps }
  assert.throws(() => domain.submitScenarioPackage(withTrial(completeChain), owner, later, catalog, saved), /英文名称/)
})

test('English name survives persistence, revision editing, rejection and approved snapshot replacement', () => {
  const saved = domain.saveScenarioPackageDraft({ ...draftOf(), englishName: '  first-name  ' }, owner, at)
  assert.equal(saved.englishName, 'first-name')
  writeScenarioPackageState({ packages: [saved], seededOwners: [owner.id] })
  const restored = readScenarioPackageState().packages[0]
  const edit = domain.editableScenarioPackageDraft(restored, owner)
  assert.equal(edit.englishName, 'first-name')
  const submitted = domain.submitScenarioPackage(withTrial(edit), owner, later, catalog, restored)
  const rejected = domain.rejectScenarioPackage(submitted, reviewer, '请调整名称', later)
  assert.equal(rejected.englishName, 'first-name')
  const rejectedEdit = domain.editableScenarioPackageDraft(rejected, owner)
  const resubmitted = domain.submitScenarioPackage(withTrial({ ...rejectedEdit, englishName: 'second-name' }), owner, later, catalog, rejected)
  const published = domain.publishScenarioPackage(resubmitted, reviewer, later, catalog)
  const revision = domain.editableScenarioPackageDraft(published, owner)
  const revisionSaved = domain.saveScenarioPackageDraft({ ...revision, englishName: 'third-name' }, owner, later, published)
  assert.equal(revisionSaved.englishName, 'third-name')
  assert.equal(revisionSaved.publishedSnapshot.englishName, 'second-name')
  assert.equal(domain.getScenarioRuntimePackage(revisionSaved).englishName, 'second-name')
})

test('changing English name invalidates previous trial while the original report remains current', () => {
  const tested = withTrial(draftOf())
  assert.equal(domain.evaluateScenarioTrialForSubmit(tested, catalog).ok, true)
  assert.equal(domain.evaluateScenarioTrialForSubmit({ ...tested, englishName: 'changed-name' }, catalog).ok, false)
  assert.equal(domain.evaluateScenarioTrialForSubmit({ ...tested, englishName: undefined }, catalog).ok, false)
})

test('legacy pending review with an absent field can be approved without translating or mutating it', () => {
  const pending = legacyReview()
  const before = JSON.stringify(pending)
  // Computed from the released 9b00691ca827 domain before the English-name field existed.
  assert.equal(pending.testReport.fingerprint, 'scenario-simulation-v2-ea0e3fd88a0df154')
  assert.equal(domain.evaluateScenarioTrialForSubmit(pending, catalog).ok, true)
  const published = domain.publishScenarioPackage(pending, reviewer, later, catalog)
  assert.equal(Object.hasOwn(published, 'englishName'), false)
  assert.equal(Object.hasOwn(published.publishedSnapshot, 'englishName'), false)
  assert.equal(JSON.stringify(pending), before)
  assert.equal(domain.evaluateRuntimeAccess(published, owner).status, 'ready')
  const editing = domain.editableScenarioPackageDraft(published, owner)
  assert.throws(() => domain.submitScenarioPackage(withTrial(editing), owner, later, catalog, published), /英文名称/)
})

test('blank or malformed present English name does not receive the legacy approval exception', () => {
  for (const englishName of ['', '  ', undefined, null, 3]) {
    const pending = { ...legacyReview(), englishName }
    assert.throws(() => domain.publishScenarioPackage(pending, reviewer, later, catalog), /英文名称/)
  }
})

test('legacy published and disabled records remain readable; malformed English names do not enter storage', () => {
  const published = domain.publishScenarioPackage(legacyReview(), reviewer, later, catalog)
  const disabled = domain.transitionScenarioPackage(published, reviewer, 'disable', later).package
  for (const item of [published, disabled]) {
    writeScenarioPackageState({ packages: [item], seededOwners: [owner.id] })
    const before = stored
    assert.deepEqual(readScenarioPackageState().packages[0], JSON.parse(JSON.stringify(item)))
    assert.equal(stored, before)
  }
  for (const englishName of [3, null, {}, []]) {
    writeScenarioPackageState({ packages: [{ ...published, englishName }], seededOwners: [owner.id] })
    assert.equal(readScenarioPackageState(), null)
  }
})
