import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

test('decision branches and explicit match choices round trip with historical storage compatibility', async () => {
  const previous = globalThis.localStorage
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true } })
  let raw = null
  globalThis.localStorage = { getItem: () => raw, setItem: (_key, value) => { raw = value } }
  try {
    const storage = await server.ssrLoadModule('/src/services/scenarioPackageStorage.ts')
    const step = (id, predecessorIds) => ({ id, skillId: id, name: id, menu: 'menu', pinnedVersion: 'v1.0.0', currentPublishedVersion: 'v1.0.0', kind: 'required', required: true, predecessorIds, dependencyState: 'available', permissions: { menu: [], skill: [], data: [], action: [] } })
    const record = { id: 'decision', name: '分支', ownerId: 'owner', version: 'v1.0.0', updatedAt: '2026-11-20T14:00:00Z', description: '', targetAudience: '', status: 'draft', steps: [step('a', []), step('b', ['a']), step('c', ['a'])], health: { status: 'healthy', explanations: [], blockedStepIds: [], degradedStepIds: [] } }
    storage.writeScenarioPackageState({ packages: [record], seededOwners: [] })
    assert.equal(storage.readScenarioPackageState().packages[0].steps[0].branchDecision, undefined)
    record.steps[0].branchDecision = { mode: 'first-match', position: { x: 200, y: 20 }, branches: [{ targetId: 'b', condition: '金额超过目标' }, { targetId: 'c', condition: '', isDefault: true }] }
    record.testRequest = { input: '模拟', expectedOutput: '', activeOptionalStepIds: [], matchedBranchKeys: ['["a","b"]'], workflowConfirmed: false, confirmedStepIds: [], approvedStepIds: [], sampleOutputs: {} }
    storage.writeScenarioPackageState({ packages: [record], seededOwners: [] })
    const restored = storage.readScenarioPackageState().packages[0]
    assert.deepEqual(restored.steps[0].branchDecision, record.steps[0].branchDecision)
    assert.deepEqual(restored.testRequest.matchedBranchKeys, record.testRequest.matchedBranchKeys)
    record.steps[0].branchDecision.mode = 'all-match'
    record.steps[0].branchDecision.unknownHandling = 'default'
    record.testRequest.unknownDecisionIds = ['a']
    storage.writeScenarioPackageState({ packages: [record], seededOwners: [] })
    const allMatching = storage.readScenarioPackageState().packages[0]
    assert.deepEqual(allMatching.steps[0].branchDecision, record.steps[0].branchDecision)
    assert.deepEqual(allMatching.testRequest.unknownDecisionIds, ['a'])
    const valid = raw
    for (const bad of [null, { mode: 'random-match', branches: [] }, { mode: 'first-match', branches: [null] }, { mode: 'first-match', branches: [{ targetId: 'b', condition: '条件', isDefault: 'yes' }] }]) {
      const corrupted = JSON.parse(valid)
      corrupted.packages[0].steps[0].branchDecision = bad
      raw = JSON.stringify(corrupted)
      assert.equal(storage.readScenarioPackageState(), null)
    }
    const corruptedRequest = JSON.parse(valid)
    corruptedRequest.packages[0].testRequest.matchedBranchKeys = [7]
    raw = JSON.stringify(corruptedRequest)
    assert.equal(storage.readScenarioPackageState(), null)
  } finally {
    await server.close()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})
