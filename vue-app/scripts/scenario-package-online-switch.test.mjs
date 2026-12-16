import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { createServer as createHttpServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { createPinia, setActivePinia } from 'pinia'
import { createSSRApp, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter, matchedRouteKey } from 'vue-router'
import { scenarioPmActor, scenarioPmPermissions } from './helpers/scenarioActors.mjs'

const previousStorage = globalThis.localStorage
const previousDocument = globalThis.document
const storage = new Map()
globalThis.document = { querySelector() { return null } }
globalThis.localStorage = { getItem(key) { return storage.get(key) ?? null }, setItem(key, value) { storage.set(key, value) }, removeItem(key) { storage.delete(key) } }
const host = createHttpServer()
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', server: { middlewareMode: true, hmr: { server: host } }, appType: 'custom' })
const [{ default: View }, { useAppStore }, { useScenarioSkillPackagesStore }, domain, testing] = await Promise.all([
  server.ssrLoadModule('/src/views/agent/AgentSkillsView.vue'), server.ssrLoadModule('/src/stores/app.ts'),
  server.ssrLoadModule('/src/stores/scenarioSkillPackages.ts'), server.ssrLoadModule('/src/domain/scenarioSkillPackages.js'), server.ssrLoadModule('/src/domain/scenarioPackageTesting.js')
])
after(async () => {
  await server.close(); host.close()
  if (previousStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = previousStorage
  if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument
})

async function fixture() {
  storage.clear()
  const pinia = createPinia(); setActivePinia(pinia)
  const account = useAppStore(); account.user = 'switch-reviewer'; account.permissions = ['*']
  const notices = []; account.notify = message => notices.push(message)
  const store = useScenarioSkillPackagesStore()
  const owner = scenarioPmActor('switch-owner', ['employee-certification-insight', 'workplace-segment-operations'], ['switch-package'])
  const steps = store.selectableSkills.filter(item => ['employee-certification-insight', 'workplace-segment-operations'].includes(item.id)).map((skill, index, skills) => domain.createPinnedScenarioStep(skill, { id: skill.id, predecessorId: index ? skills[index - 1].id : null, task: '分析当前业务信息' }))
  owner.permissions = scenarioPmPermissions(steps, ['switch-package'])
  const request = { input: '检查节点输出', expectedOutput: '', activeOptionalStepIds: [], confirmedStepIds: [], approvedStepIds: [], sampleOutputs: Object.fromEntries(steps.map(step => [step.id, '模拟结果'])) }
  const draft = { id: 'switch-package', name: '开关测试', englishName: 'switch-package', description: '', targetAudience: '', ownerId: owner.id, steps }
  const tested = { ...draft, testRequest: request, testReport: testing.runScenarioSimulation(draft, store.selectableSkills, request, owner) }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/agent/skills', component: { template: '<div />' } }] })
  await router.push({ path: '/agent/skills', query: { tab: 'packages' } })
  let state
  const app = createSSRApp({ ...View, setup(props, context) { state = View.setup(props, context); return state } })
  app.use(pinia); app.use(router); app.provide(matchedRouteKey, shallowRef(router.currentRoute.value.matched[0]))
  await renderToString(app)
  const html = async () => { const view = createSSRApp({ ...View, setup() { return state } }); view.use(pinia); view.use(router); view.provide(matchedRouteKey, shallowRef(router.currentRoute.value.matched[0])); return renderToString(view) }
  return { state, store, account, notices, owner, tested, html, publish() { store.submitDraft(tested, owner); return store.approvePackage(draft.id, { id: account.user, permissions: account.permissions }) } }
}

test('published switch directly persists off/on using existing lifecycle without opening details', async () => {
  const f = await fixture(); let item = f.publish()
  assert.equal(f.state.packageOnlineState(item), 'published')
  const pending = f.state.togglePackageOnline(item)
  assert.equal(f.state.packageOnlineBusyId.value, item.id)
  assert.equal(f.store.findPackage(item.id).onlineStatus, 'published', 'do not optimistically change before store success')
  await f.state.togglePackageOnline(item)
  await pending
  item = f.store.findPackage(item.id)
  assert.equal(item.onlineStatus, 'disabled')
  assert.equal(item.auditEvents.filter(event => event.type === 'disabled').length, 1)
  assert.equal(f.state.packageDetailId.value, '')
  assert.equal(f.state.packageOnlineBusyId.value, '')
  await f.state.togglePackageOnline(item)
  assert.equal(f.store.findPackage(item.id).onlineStatus, 'published')
  assert.match(f.notices.at(-1), /已启用/)
})

test('first unpublished revisions have no switch action and individual accounts cannot change the online state', async () => {
  const f = await fixture()
  const fresh = f.store.saveDraft(f.tested, f.owner)
  assert.equal(f.state.packageOnlineState(fresh), 'unpublished')
  await f.state.togglePackageOnline(fresh)
  assert.equal(f.store.findPackage(fresh.id).onlineStatus, 'unpublished')
  const other = await fixture(); const item = other.publish()
  other.account.user = other.owner.id; other.account.permissions = other.owner.permissions
  assert.equal(other.state.canTogglePackageOnline(item), false)
  await other.state.togglePackageOnline(item)
  assert.equal(other.store.findPackage(item.id).onlineStatus, 'published')
})

test('revision state and dependency pause remain independent from the online switch', async () => {
  const f = await fixture(); const published = f.publish()
  const edited = f.store.editableDraft(published.id, f.owner)
  const saved = f.store.saveDraft(edited, f.owner)
  assert.equal(saved.status, 'draft')
  assert.equal(f.state.packageOnlineState(saved), 'published')
  await f.state.togglePackageOnline(saved)
  const disabled = f.store.findPackage(saved.id)
  assert.equal(disabled.status, 'draft')
  assert.equal(disabled.onlineStatus, 'disabled')
  assert.equal(disabled.publishedSnapshot.version, published.version)
  assert.equal(f.state.packageOnlineState({ ...published, health: { ...published.health, status: 'paused' } }), 'published')
})

test('store errors keep the prior visible state, show row feedback, and never toast success', async () => {
  const f = await fixture(); const published = f.publish()
  f.store.disablePackage = () => ({ ok: false, reasons: ['保存失败，请重试'] })
  await f.state.togglePackageOnline(published)
  assert.equal(f.store.findPackage(published.id).onlineStatus, 'published')
  assert.match(f.state.packageOnlineError.value.message, /保存失败/)
  assert.equal(f.state.packageOnlineError.value.id, published.id)
  assert.deepEqual(f.notices, [])
  assert.equal(f.state.packageOnlineBusyId.value, '')
})

test('permission or version changes before the write cannot flip a stale row', async () => {
  const f = await fixture(); const published = f.publish()
  const pending = f.state.togglePackageOnline(published)
  f.account.permissions = []
  await pending
  assert.equal(f.store.findPackage(published.id).onlineStatus, 'published')
  assert.ok(f.state.packageOnlineError.value.message)
  f.account.permissions = ['*']
  f.store.disablePackage(published.id, { id: f.account.user, permissions: f.account.permissions })
  await f.state.togglePackageOnline(published)
  assert.equal(f.store.findPackage(published.id).onlineStatus, 'disabled')
})


test('the operation column renders an accessible switch and a non-interactive unpublished label', async () => {
  const f = await fixture(); const published = f.publish()
  let html = await f.html()
  let row = html.match(/<tr[^>]*data-package-id="switch-package"[\s\S]*?<\/tr>/)?.[0] || ''
  assert.match(row, /role="switch"/)
  assert.match(row, /aria-checked="true"/)
  assert.match(row, />已启用<\/em>/)
  await f.state.togglePackageOnline(published)
  html = await f.html(); row = html.match(/<tr[^>]*data-package-id="switch-package"[\s\S]*?<\/tr>/)?.[0] || ''
  assert.match(row, /aria-checked="false"/)
  assert.match(row, />已停用<\/em>/)
  const fresh = await fixture(); fresh.store.saveDraft(fresh.tested, fresh.owner)
  html = await fresh.html(); row = html.match(/<tr[^>]*data-package-id="switch-package"[\s\S]*?<\/tr>/)?.[0] || ''
  assert.match(row, />未发布<\/span>/)
  assert.doesNotMatch(row, /role="switch"/)
})

test('review revision can switch its approved release while a submitting admin retains the existing restriction', async () => {
  const f = await fixture(); const published = f.publish()
  const edited = f.store.editableDraft(published.id, f.owner)
  const report = testing.runScenarioSimulation(edited, f.store.selectableSkills, f.tested.testRequest, f.owner)
  const queued = f.store.submitDraft({ ...edited, testReport: report, testRequest: report.request }, f.owner)
  await f.state.togglePackageOnline(queued)
  const current = f.store.findPackage(queued.id)
  assert.equal(current.status, 'review')
  assert.equal(current.onlineStatus, 'disabled')
  assert.equal(current.publishedSnapshot.version, published.version)
  f.account.user = f.owner.id; f.account.permissions = ['*']
  assert.equal(f.state.canTogglePackageOnline(current), false)
  await f.state.togglePackageOnline(current)
  assert.equal(f.store.findPackage(current.id).onlineStatus, 'disabled')
})
