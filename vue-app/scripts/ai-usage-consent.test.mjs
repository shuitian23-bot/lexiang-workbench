import assert from 'node:assert/strict'
import test, { after, beforeEach } from 'node:test'
import { createServer as createHttpServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { createPinia, setActivePinia } from 'pinia'

const saved = Object.fromEntries(['window', 'document', 'localStorage', 'fetch'].map(key => [key, globalThis[key]]))
const entries = new Map(), requests = []
const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)), removeItem: key => entries.delete(key) }
globalThis.localStorage = storage
globalThis.window = { localStorage: storage, innerWidth: 1280, location: { origin: 'http://notice.test' } }
globalThis.document = { documentElement: { classList: { add() {}, remove() {} } }, body: { classList: { add() {}, remove() {} } }, querySelector() { return null } }
globalThis.fetch = async (url, options) => { requests.push({ url, body: options?.body }); return { ok: true, json: async () => ({ reply: 'QA isolated reply' }) } }
const host = createHttpServer()
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: { server: host } } })
const { useAIStore } = await server.ssrLoadModule('/src/stores/ai.ts')
const { useAppStore } = await server.ssrLoadModule('/src/stores/app.ts')
const { useScenarioSkillPackagesStore } = await server.ssrLoadModule('/src/stores/scenarioSkillPackages.ts')
beforeEach(() => { entries.clear(); requests.length = 0; setActivePinia(createPinia()) })
after(async () => {
  await server.close(); host.close()
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete globalThis[key]
    else globalThis[key] = value
  }
})
function fixture() {
  const app = useAppStore(); app.user = 'notice-alice'; app.permissions = ['*']
  return { app, ai: useAIStore(), scenario: useScenarioSkillPackagesStore() }
}
function pendingApplicationFixture() {
  const { scenario } = fixture()
  const item = JSON.parse(JSON.stringify(scenario.packages.find(row => row.status === 'published' && row.health.status === 'healthy')))
  assert.ok(item)
  for (const row of [item, item.publishedSnapshot].filter(Boolean)) { row.id = 'usage-application-fixture'; row.requiresConfirmation = true }
  storage.setItem('leai_scenario_skill_packages_v1', JSON.stringify({ schemaVersion: 2, packages: [item], seededOwners: [] }))
  setActivePinia(createPinia())
  return { ...fixture(), id: item.id }
}

test('opening, reconsidering and reviewing never grant consent or execute a request', async () => {
  const { ai } = fixture()
  ai.inputText = '保留草稿'
  ai.attachFile({ name: 'draft.txt', text: 'attachment draft' })
  ai.toggleOpen(true)
  assert.equal(ai.open, false)
  assert.equal(ai.usageNoticeOpen, true)
  ai.dismissUsageNotice()
  assert.equal(ai.inputText, '保留草稿')
  assert.equal(ai.attachedFiles.length, 1)
  assert.equal(ai.messages.length, 0)
  ai.reviewUsageNotice()
  await ai.acceptUsageNotice()
  assert.equal(ai.open, false)
  ai.dismissUsageNotice()
  ai.toggleOpen(true)
  assert.equal(ai.usageNoticeMode, 'consent')
  await ai.acceptUsageNotice()
  assert.equal(ai.open, true)
  assert.equal(requests.length, 0)
  ai.toggleOpen(false); ai.toggleOpen(true)
  assert.equal(ai.usageNoticeOpen, false)
})

test('shortcut waits without sending or clearing draft and agreement resumes exactly once', async () => {
  const { ai } = fixture()
  ai.toggleOpen(true)
  ai.quickSend('QA original request', 'portal.home')
  ai.quickSend('QA duplicate must not replace original', 'portal.home')
  assert.equal(ai.inputText, 'QA original request')
  assert.equal(ai.messages.length, 0)
  assert.equal(ai.queuedMessages.length, 0)
  assert.equal(requests.length, 0)
  ai.dismissUsageNotice()
  assert.equal(ai.inputText, 'QA original request')
  ai.quickSend('QA original request', 'portal.home')
  const resumed = ai.acceptUsageNotice()
  await ai.acceptUsageNotice()
  await resumed
  assert.equal(requests.length, 1)
  assert.equal(ai.messages.filter(row => row.role === 'user').length, 1)
  assert.equal(ai.inputText, '')
})

test('direct send and task actions cannot bypass usage agreement', async () => {
  const { ai } = fixture()
  ai.inputText = '批量授权演示'
  await ai.send('dashboard.geo')
  assert.equal(ai.messages.length, 0)
  assert.equal(ai.inputText, '批量授权演示')
  ai.dismissUsageNotice()
  await ai.runTaskAction({ type: 'report', label: 'QA report' }, 'portal.home')
  assert.equal(ai.messages.length, 0)
  ai.dismissUsageNotice()
  assert.equal(requests.length, 0)
})

test('opening AI during onboarding only shows the panel and the first send still requires consent', async () => {
  const { ai } = fixture()
  ai.inputText = 'QA guide draft'
  ai.attachFile({ name: 'draft.txt', text: 'attachment draft' })

  assert.equal(ai.openPanelForOnboarding(), true)
  assert.equal(ai.open, true)
  assert.equal(ai.usageNoticeOpen, false)
  assert.equal(ai.messages.length, 0)
  assert.equal(requests.length, 0)

  await ai.send('portal.home')
  assert.equal(ai.usageNoticeOpen, true)
  assert.equal(ai.openPanelForOnboarding(), false)
  assert.equal(ai.usageNoticeOpen, true)
  assert.equal(ai.inputText, 'QA guide draft')
  assert.equal(ai.attachedFiles.length, 1)
  assert.equal(ai.messages.length, 0)
  assert.equal(ai.queuedMessages.length, 0)
  assert.equal(requests.length, 0)
  ai.dismissUsageNotice()
  assert.equal(ai.inputText, 'QA guide draft')
  assert.equal(ai.attachedFiles.length, 1)

  ai.toggleOpen(false)
  ai.toggleOpen(true)
  assert.equal(ai.open, false)
  assert.equal(ai.usageNoticeOpen, true)
  assert.equal(requests.length, 0)
})

test('accepting a captured request keeps a newer draft and a task action resumes once', async () => {
  const { ai } = fixture()
  await ai.runTaskAction({ type: 'report', label: 'QA report' }, 'portal.home')
  const resumed = ai.acceptUsageNotice()
  await ai.acceptUsageNotice(); await resumed
  assert.equal(ai.messages.length, 1)
  assert.equal(requests.length, 0)
  setActivePinia(createPinia())
  const fresh = fixture().ai
  fresh.inputText = 'QA original captured request'
  await fresh.send('portal.home')
  fresh.inputText = '更新后的草稿应保留'
  await fresh.acceptUsageNotice()
  assert.equal(fresh.inputText, '更新后的草稿应保留')
  assert.equal(requests.length, 1)
  assert.ok(requests[0].body.includes('QA original captured request'))
  assert.ok(!requests[0].body.includes('更新后的草稿应保留'))
})

test('a pending action is discarded on account changes and a fresh store asks again', async () => {
  const { app, ai } = fixture()
  ai.quickSend('QA account scoped request', 'portal.home')
  app.user = 'notice-bob'
  assert.equal(ai.usageNoticeOpen, false)
  app.user = 'notice-alice'
  await ai.acceptUsageNotice()
  assert.equal(ai.messages.length, 0)
  assert.equal(requests.length, 0)
  ai.toggleOpen(true)
  await ai.acceptUsageNotice()
  app.user = 'notice-bob'; ai.toggleOpen(true)
  assert.equal(ai.usageNoticeOpen, true)
  app.user = 'notice-alice'; ai.toggleOpen(true)
  assert.equal(ai.open, true)
  setActivePinia(createPinia())
  const reloaded = fixture().ai
  reloaded.toggleOpen(true)
  assert.equal(reloaded.open, false)
  assert.equal(reloaded.usageNoticeOpen, true)
  assert.equal(requests.length, 0)
})

test('local scenario applications repeat, confirm and cancel without granting AI usage agreement', async () => {
  const { ai, id } = pendingApplicationFixture()
  const actionOf = type => ai.messages.flatMap(row => row.actionItems || []).find(row => row.type === type)
  ai.inputText = '保留我的未发送问题'
  assert.equal(ai.applyScenarioPackage(id).ok, true)
  assert.equal(ai.open, true)
  assert.equal(ai.usageNoticeOpen, false)
  assert.equal(ai.messages.filter(row => row.role === 'user').length, 1)
  const cancelledConfirm = actionOf('scenario_application_confirm')
  const cancel = actionOf('scenario_application_cancel')
  assert.ok(cancelledConfirm)
  assert.ok(cancel)
  await ai.runTaskAction(cancel, 'agent.skills')
  assert.equal(ai.usageNoticeOpen, false)
  assert.match(ai.messages.at(-1).text, /已取消/)
  const cancelledCount = ai.messages.length
  await ai.runTaskAction(cancelledConfirm, 'agent.skills')
  assert.equal(ai.messages.length, cancelledCount, 'A cancelled workflow cannot later be confirmed')
  assert.equal(ai.usageNoticeOpen, false)

  assert.equal(ai.applyScenarioPackage(id).ok, true)
  assert.equal(ai.usageNoticeOpen, false)
  const confirm = actionOf('scenario_application_confirm')
  assert.ok(confirm)
  await ai.runTaskAction(confirm, 'agent.skills')
  assert.equal(ai.usageNoticeOpen, false)
  assert.match(ai.messages.at(-1).text, /POC 应用测试完成/)
  const completedCount = ai.messages.length
  await ai.runTaskAction(confirm, 'agent.skills')
  assert.equal(ai.messages.length, completedCount, 'A workflow confirmation is consumed exactly once')
  assert.equal(ai.inputText, '保留我的未发送问题')
  assert.equal(requests.length, 0, 'Local application never invokes a chat or business API')

  ai.inputText = 'QA ordinary conversation still needs agreement'
  await ai.send('agent.skills')
  assert.equal(ai.usageNoticeOpen, true, 'Local application must not silently accept the AI usage agreement')
  assert.equal(ai.messages.length, completedCount)
  assert.equal(ai.inputText, 'QA ordinary conversation still needs agreement')
  assert.equal(requests.length, 0)
})

test('permission revocation still blocks local application and consumes its pending confirmation without a usage notice', async () => {
  const { ai, app, id } = pendingApplicationFixture()
  assert.equal(ai.applyScenarioPackage(id).ok, true)
  assert.equal(ai.usageNoticeOpen, false)
  const confirm = ai.messages.flatMap(row => row.actionItems || []).find(row => row.type === 'scenario_application_confirm')
  assert.ok(confirm)
  app.permissions = []
  const count = ai.messages.length
  await ai.runTaskAction(confirm, 'agent.skills')
  assert.equal(ai.messages.length, count, 'A revoked permission cannot complete the pending application')
  assert.equal(ai.usageNoticeOpen, false)
  assert.equal(ai.messages.flatMap(row => row.actionItems || []).filter(row => row.type === 'scenario_application_confirm').length, 0)
  assert.equal(ai.applyScenarioPackage(id).ok, false)
  assert.equal(ai.messages.length, count)
  assert.equal(ai.usageNoticeOpen, false)
  assert.equal(requests.length, 0)
})
