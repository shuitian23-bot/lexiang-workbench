import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

test('multi-parent records survive storage but malformed parent arrays never load', async () => {
  const previous = globalThis.localStorage
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true } })
  let raw = null
  globalThis.localStorage = { getItem: () => raw, setItem: (_key, value) => { raw = value } }
  try {
    const storage = await server.ssrLoadModule('/src/services/scenarioPackageStorage.ts')
    const node = (id, predecessorIds) => ({ id, skillId: id, name: id, menu: 'menu', pinnedVersion: 'v1.0.0', currentPublishedVersion: 'v1.0.0', kind: 'required', required: true, predecessorIds, dependencyState: 'available', permissions: { menu: [], skill: [], data: [], action: [] } })
    const record = { id: 'diamond', name: '分支', ownerId: 'pm-li', version: 'v1.0.0', updatedAt: '2026-11-10T14:00:00Z', description: '两个分析分支后汇总', targetAudience: '运营', status: 'draft', steps: [node('a', []), node('b', ['a']), node('c', ['a']), node('d', ['b', 'c'])], health: { status: 'healthy', explanations: [], blockedStepIds: [], degradedStepIds: [] } }
    storage.writeScenarioPackageState({ packages: [record], seededOwners: [] })
    assert.deepEqual(storage.readScenarioPackageState().packages[0].steps[3].predecessorIds, ['b', 'c'])
    const valid = raw
    for (const malformed of ['a', null, [null], [7], ['a', 'a'], ['']]) {
      const state = JSON.parse(valid)
      state.packages[0].steps[3].predecessorIds = malformed
      raw = JSON.stringify(state)
      assert.equal(storage.readScenarioPackageState(), null, `must reject malformed parents ${JSON.stringify(malformed)}`)
    }
  } finally {
    await server.close()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})

test('historical saved diamond remains isolated and is restored without replacing records', async () => {
  const previous = globalThis.localStorage
  let raw = null
  globalThis.localStorage = { getItem: () => raw, setItem: (_key, value) => { raw = value }, removeItem: () => { raw = null } }
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true } })
  try {
    const { createPinia, setActivePinia } = await import('pinia')
    const { useScenarioSkillPackagesStore } = await server.ssrLoadModule('/src/stores/scenarioSkillPackages.ts')
    const storage = await server.ssrLoadModule('/src/services/scenarioPackageStorage.ts')
    setActivePinia(createPinia())
    const store = useScenarioSkillPackagesStore()
    const supported = store.findPackage('seed-scenario-decision-branches')
    const historical = { ...supported, id: 'seed-scenario-parallel-join', name: '历史分支汇合', steps: supported.steps.slice(0, 4) }
    delete historical.steps[0].branchDecision
    historical.steps[3].predecessorIds = ['branch-operations', 'branch-gmv']
    delete historical.testReport
    delete historical.testRequest
    storage.writeScenarioPackageState({ packages: [historical], seededOwners: ['pm-li'] })
    setActivePinia(createPinia())
    const reloaded = useScenarioSkillPackagesStore()
    const seed = reloaded.findPackage(historical.id)
    assert.equal(seed.status, 'published')
    assert.deepEqual(seed.steps[3].predecessorIds, ['branch-operations', 'branch-gmv'])
    assert.equal(seed.steps[3].id, supported.steps[3].id)
    seed.steps[3].predecessorIds.pop()
    assert.deepEqual(reloaded.findPackage(seed.id).steps[3].predecessorIds, ['branch-operations', 'branch-gmv'])
    const saved = { ...seed, name: '用户已修改的记录' }
    storage.writeScenarioPackageState({ packages: [saved], seededOwners: ['pm-li'] })
    setActivePinia(createPinia())
    const restored = useScenarioSkillPackagesStore().findPackage(seed.id)
    assert.equal(restored.name, '用户已修改的记录')
    assert.deepEqual(restored.steps[3].predecessorIds, ['branch-operations'])
  } finally {
    await server.close()
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})
