import assert from 'node:assert/strict'
import test, { after, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'vite'
import { createPinia, setActivePinia } from 'pinia'

const previous = Object.fromEntries(['window', 'document', 'localStorage', 'fetch'].map(key => [key, globalThis[key]]))
const entries = new Map()
const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)), removeItem: key => entries.delete(key) }
globalThis.localStorage = storage
globalThis.window = { localStorage: storage, innerWidth: 1280, location: { origin: 'http://business.test', pathname: '/admin-vue/' }, addEventListener() {}, removeEventListener() {} }
globalThis.document = { documentElement: { classList: { add() {}, remove() {} } }, body: { classList: { add() {}, remove() {} } }, querySelector() { return null } }
globalThis.fetch = () => { throw new Error('Business preferences and POC application must not call business APIs') }
const host = createHttpServer()
const server = await createServer({ root: new URL('..', import.meta.url).pathname, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: { server: host } } })
const { useBusinessSkillsStore } = await server.ssrLoadModule('/src/stores/businessSkills.ts')
const { createBusinessSkillPreferences, BUSINESS_SKILL_PREFERENCE_PREFIX } = await server.ssrLoadModule('/src/services/businessSkillPreferences.ts')
const { scopedDemoStorage, POC_STORAGE_PREFIX } = await server.ssrLoadModule('/src/services/pocIsolation.ts')
const { useAppStore } = await server.ssrLoadModule('/src/stores/app.ts')
const { useAIStore } = await server.ssrLoadModule('/src/stores/ai.ts')
const { useScenarioSkillPackagesStore } = await server.ssrLoadModule('/src/stores/scenarioSkillPackages.ts')
const { useSkillHubStore } = await server.ssrLoadModule('/src/stores/skillHub.ts')
beforeEach(() => { entries.clear(); setActivePinia(createPinia()) })
after(async () => {
  await server.close(); host.close()
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete globalThis[key]
    else globalThis[key] = value
  }
})
const copy = value => JSON.parse(JSON.stringify(value))
const packageKey = 'leai_scenario_skill_packages_v1'
function fixture({ confirmation = false } = {}) {
  useAppStore().user = 'business-reader'; useAppStore().permissions = ['*']
  const source = useScenarioSkillPackagesStore().packages.find(item => item.status === 'published' && item.health.status === 'healthy')
  assert.ok(source, 'needs a current usable published package')
  const item = copy(source)
  for (const record of [item, item.publishedSnapshot].filter(Boolean)) {
    record.id = 'business-fixture'; record.name = '正式场景'; record.requiresConfirmation = confirmation
  }
  storage.setItem(packageKey, JSON.stringify({ schemaVersion: 2, packages: [item], seededOwners: [] }))
  setActivePinia(createPinia())
  const app = useAppStore(); app.user = 'business-reader'; app.permissions = ['*']
  const scenario = useScenarioSkillPackagesStore(), business = useBusinessSkillsStore(), ai = useAIStore()
  return { app, scenario, business, ai, id: item.id }
}
function mutatePackage(id, update) {
  const state = JSON.parse(storage.getItem(packageKey))
  update(state.packages.find(item => item.id === id))
  storage.setItem(packageKey, JSON.stringify(state))
}
const confirmAction = ai => ai.messages.flatMap(message => message.actionItems || []).find(action => action.type === 'scenario_application_confirm')

test('personal on/off persists per account without touching publication, approved snapshot or audit events', () => {
  const { app, business, id } = fixture()
  const before = storage.getItem(packageKey)
  assert.equal(business.cards.find(item => item.packageId === id).enabled, true)
  assert.equal(business.setEnabled(id, false).ok, true)
  assert.equal(business.canUse(id).ok, false)
  app.user = 'another-reader'
  assert.equal(business.canUse(id).ok, true)
  app.user = 'business-reader'
  assert.equal(business.canUse(id).ok, false)
  setActivePinia(createPinia()); useAppStore().user = 'business-reader'; useAppStore().permissions = ['*']
  assert.equal(useBusinessSkillsStore().canUse(id).ok, false, 'reopening retains preference')
  assert.equal(storage.getItem(packageKey), before)
})

test('missing application authority is displayed unavailable without erasing the personal preference', () => {
  const { app, business, id } = fixture()
  assert.equal(business.cards.find(item => item.packageId === id).enabled, true)
  app.permissions = []
  assert.equal(business.cards.find(item => item.packageId === id).enabled, false)
  assert.equal(business.setEnabled(id, true).ok, false)
  app.permissions = ['*']
  assert.equal(business.cards.find(item => item.packageId === id).enabled, true)
})

test('normal and POC personal preferences stay in separate storage spaces', () => {
  const normal = createBusinessSkillPreferences(() => scopedDemoStorage(() => storage, false))
  const poc = createBusinessSkillPreferences(() => scopedDemoStorage(() => storage, true))
  assert.equal(normal.write('same-account', 'same-package', false), true)
  assert.equal(poc.read('same-account', 'same-package'), true)
  assert.equal(poc.write('same-account', 'same-package', true), true)
  assert.equal(normal.read('same-account', 'same-package'), false)
  assert.equal([...entries.keys()].filter(key => key.includes(BUSINESS_SKILL_PREFERENCE_PREFIX)).length, 2)
  assert.ok([...entries.keys()].some(key => key.startsWith(POC_STORAGE_PREFIX)))
})

test('broken preference storage fails closed and reports unsuccessful writes', () => {
  const broken = createBusinessSkillPreferences(() => ({ getItem() { throw new Error('denied') }, setItem() { throw new Error('full') } }))
  assert.equal(broken.read('reader', 'package'), false)
  assert.equal(broken.write('reader', 'package', true), false)
  assert.equal(broken.write('', 'package', true), false)
})

test('draft/review without publication is absent while revisions retain the approved business title and version', () => {
  const { business, ai, id } = fixture()
  mutatePackage(id, item => { item.status = 'review'; item.name = '未审核标题'; item.version = 'v99.0.0' })
  business.refresh()
  const card = business.cards.find(item => item.packageId === id)
  assert.equal(card.title, '正式场景')
  assert.notEqual(card.usage, 'v99.0.0')
  assert.equal(ai.applyScenarioPackage(id, { preferPublished: true }).ok, true)
  assert.equal(useScenarioSkillPackagesStore().applicationPackage(id, { preferPublished: true }).versionSource, 'approved_release')
  assert.match(ai.messages.at(-1).text, /正式场景/)
  assert.doesNotMatch(ai.messages.at(-1).text, /未审核标题|v99\.0\.0/)
  mutatePackage(id, item => { delete item.publishedSnapshot; item.onlineStatus = 'unpublished' })
  business.refresh()
  assert.equal(business.cards.some(item => item.packageId === id), false)
})

test('administrator global disabling cannot be reversed by the personal switch or an assistant selection', () => {
  const { business, ai, id } = fixture()
  mutatePackage(id, item => { item.status = 'disabled'; item.onlineStatus = 'disabled' })
  business.refresh()
  const card = business.cards.find(item => item.packageId === id)
  assert.equal(card.enabled, false)
  assert.match(card.blockedReason, /管理员已停用/)
  assert.equal(business.setEnabled(id, true).ok, false)
  assert.equal(ai.applyScenarioPackage(id, { preferPublished: true }).ok, false)
  assert.equal(JSON.parse(storage.getItem(packageKey)).packages[0].onlineStatus, 'disabled')
})

for (const dependencyState of ['disabled', 'new-release']) {
  test(`a ${dependencyState} dependency cannot be restored by personal enabling`, () => {
    const { business, scenario, id } = fixture()
    const step = scenario.applicationPackage(id, { preferPublished: true }).steps[0]
    const skill = useSkillHubStore().items.find(item => item.name === step.skillId)
    assert.ok(skill)
    if (dependencyState === 'disabled') skill.onlineStatus = 'disabled'
    else skill.online = 'v999.0.0'
    business.refresh()
    const card = business.cards.find(item => item.packageId === id)
    assert.equal(card.enabled, false)
    assert.ok(card.blockedReason)
    assert.equal(business.setEnabled(id, true).ok, false)
  })
}

test('personal disabling after opening a business confirmation prevents the old action from applying', async () => {
  const { business, ai, id } = fixture({ confirmation: true })
  assert.equal(ai.applyScenarioPackage(id, { preferPublished: true }).ok, true)
  const action = confirmAction(ai)
  assert.ok(action)
  business.setEnabled(id, false)
  await ai.runTaskAction(action, 'agent.skills')
  assert.match(ai.messages.at(-1).text, /失效/)
  assert.doesNotMatch(ai.messages.at(-1).text, /POC 应用测试完成/)
})

test('business runtime mixes published scenario cards with existing nine examples and escapes stored text', () => {
  const source = readFileSync(new URL('../src/adapters/legacyWorkbench/runtime/workbench-pages.js', import.meta.url), 'utf8')
  const extract = name => {
    const start = source.indexOf(`function ${name}(`)
    const end = source.indexOf('\nfunction ', start + 1)
    return source.slice(start, end < 0 ? undefined : end)
  }
  const context = createContext({ window: { __leaiGetBusinessScenarioCards: () => [{
    packageId: 'x" onclick="bad', title: '<img src=x onerror=bad>', icon: 'metrics', desc: '<script>bad</script>',
    enabled: true, tags: ['场景测试'], creator: '<owner>', usage: 'v1.0.0', blockedReason: '', canUse: true
  }] } })
  runInContext(`${extract('skillActionEscape')}\n${extract('renderAgentSkillsManager')}`, context)
  const html = runInContext("renderAgentSkillsManager({mode:'modal'})", context)
  assert.equal((html.match(/class="agent-skill-card"/g) || []).length, 10)
  assert.match(html, /经营指标解读/)
  assert.match(html, /在助手中使用/)
  assert.match(html, /仅影响本账号/)
  assert.doesNotMatch(html, /<img src=x|<script>bad|data-package-id="x" onclick="bad/)
  assert.match(html, /&lt;img/)
})
