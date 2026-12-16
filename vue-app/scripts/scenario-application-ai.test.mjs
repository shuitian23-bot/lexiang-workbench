import assert from 'node:assert/strict'
import test, { after, beforeEach } from 'node:test'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'vite'
import { createPinia, setActivePinia } from 'pinia'

const saved = Object.fromEntries(['window', 'document', 'localStorage', 'fetch'].map(key => [key, globalThis[key]]))
const entries = new Map()
const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)), removeItem: key => entries.delete(key) }
globalThis.localStorage = storage
globalThis.window = { localStorage: storage, innerWidth: 1280, location: { origin: 'http://application.test' } }
globalThis.document = { documentElement: { classList: { add() {}, remove() {} } }, body: { classList: { add() {}, remove() {} } }, querySelector() { return null } }
globalThis.fetch = () => { throw new Error('Scenario application must not call a business or chat API') }
const host = createHttpServer()
const server = await createServer({ root: new URL('..', import.meta.url).pathname, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: { server: host } } })
const { useAIStore } = await server.ssrLoadModule('/src/stores/ai.ts')
const { useAppStore } = await server.ssrLoadModule('/src/stores/app.ts')
const { useScenarioSkillPackagesStore } = await server.ssrLoadModule('/src/stores/scenarioSkillPackages.ts')
beforeEach(() => { entries.clear(); setActivePinia(createPinia()) })
after(async () => {
  await server.close(); host.close()
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete globalThis[key]
    else globalThis[key] = value
  }
})
const copy = value => JSON.parse(JSON.stringify(value))
function fixture(confirmation = false) {
  const initialAccount = useAppStore(); initialAccount.user = 'application-tester'; initialAccount.permissions = ['*']
  const source = useScenarioSkillPackagesStore().packages.find(item => item.status === 'published' && item.health.status === 'upgrade_required')
  assert.ok(source)
  const item = copy(source)
  for (const record of [item, item.publishedSnapshot].filter(Boolean)) {
    record.id = 'application-ai-fixture'; record.requiresConfirmation = confirmation
    // Application flows need a maintained release; the old upgrade seed is covered separately.
    record.steps.forEach(step => { step.pinnedVersion = step.currentPublishedVersion; step.hasNewerPublishedVersion = false; step.dependencyState = 'available' })
  }
  storage.setItem('leai_scenario_skill_packages_v1', JSON.stringify({ schemaVersion: 2, packages: [item], seededOwners: [] }))
  setActivePinia(createPinia())
  const app = useAppStore(); app.user = 'application-tester'; app.permissions = ['*']
  const ai = useAIStore()
  return { app, scenario: useScenarioSkillPackagesStore(), ai, id: item.id }
}
const confirmationAction = ai => ai.messages.flatMap(message => message.actionItems || []).find(action => action.type === 'scenario_application_confirm')

test('applying a reviewed package opens a local preview without changing the composer or package', () => {
  const { ai, scenario, id } = fixture()
  const before = copy(scenario.findPackage(id))
  ai.inputText = '保留我的未发送问题'
  assert.equal(ai.applyScenarioPackage(id).ok, true)
  assert.equal(ai.open, true)
  assert.equal(ai.usageNoticeOpen, false)
  assert.equal(ai.inputText, '保留我的未发送问题')
  assert.equal(ai.messages.length, 2)
  assert.match(ai.messages[1].text, /技能包应用测试/)
  assert.match(ai.messages[1].text, /POC|模拟|样例/)
  assert.match(ai.messages[1].text, /未调用真实/)
  assert.match(ai.messages[1].text, /v1\.2\.0/)
  assert.deepEqual(copy(scenario.findPackage(id)), before)
})

test('rejected without a publication, paused and disabled packages cannot enter application through the store API', () => {
  const { ai, scenario } = fixture()
  for (const item of scenario.packages.filter(item => item.status === 'rejected' && !item.publishedSnapshot || item.status === 'disabled' || item.health.status === 'paused')) {
    assert.equal(ai.applyScenarioPackage(item.id).ok, false, item.id)
  }
  assert.equal(ai.messages.length, 0)
})

function revisionFixture(status, confirmation = false, keepPublication = false) {
  const context = fixture(confirmation)
  const state = JSON.parse(storage.getItem('leai_scenario_skill_packages_v1'))
  const item = state.packages.find(item => item.id === context.id)
  item.status = status
  item.name = status === 'draft' ? '当前草稿内容' : '当前待审核内容'
  item.version = 'v2.0.0'
  item.auditEvents = []
  if (!keepPublication) {
    delete item.publishedSnapshot
    item.onlineStatus = 'unpublished'
  }
  storage.setItem('leai_scenario_skill_packages_v1', JSON.stringify(state))
  return context
}

for (const status of ['draft', 'review']) {
  test(`${status} application tests its current unpublished content without changing status or audit records`, () => {
    const { ai, id } = revisionFixture(status)
    const before = storage.getItem('leai_scenario_skill_packages_v1')
    assert.equal(ai.applyScenarioPackage(id).ok, true)
    const result = ai.messages.at(-1).text
    assert.match(result, status === 'draft' ? /当前草稿/ : /当前待审核/)
    assert.match(result, /v2\.0\.0/)
    assert.match(result, /未发布/)
    assert.match(result, /POC 应用测试完成/)
    assert.doesNotMatch(result, /已审核固定版本/)
    assert.equal(storage.getItem('leai_scenario_skill_packages_v1'), before)
  })

  test(`${status} with an older approved snapshot still applies the current revision`, () => {
    const { ai, id } = revisionFixture(status, false, true)
    assert.equal(ai.applyScenarioPackage(id).ok, true)
    const result = ai.messages.at(-1).text
    assert.match(result, status === 'draft' ? /当前草稿内容/ : /当前待审核内容/)
    assert.match(result, /v2\.0\.0/)
    assert.match(result, /未发布/)
    assert.doesNotMatch(result, /技能包应用测试：职场人群认证经营管理/)
  })
}

test('a pending draft confirmation expires when its current task changes in another tab', async () => {
  const { ai, id } = revisionFixture('draft', true, true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai)
  assert.ok(action)
  assert.match(ai.messages.at(-1).text, /当前草稿/)
  assert.doesNotMatch(ai.messages.at(-1).text, /已审核固定版本/)
  const state = JSON.parse(storage.getItem('leai_scenario_skill_packages_v1'))
  state.packages.find(item => item.id === id).steps[0].task = '变更后的任务范围'
  storage.setItem('leai_scenario_skill_packages_v1', JSON.stringify(state))
  await ai.runTaskAction(action, 'agent.skills')
  assert.match(ai.messages.at(-1).text, /失效/)
  assert.equal(confirmationAction(ai), undefined)
})

test('one explicit current-review confirmation completes only the POC and leaves the package pending review', async () => {
  const { ai, id } = revisionFixture('review', true)
  const before = storage.getItem('leai_scenario_skill_packages_v1')
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai)
  assert.ok(action)
  await ai.runTaskAction(action, 'agent.skills')
  assert.match(ai.messages.at(-1).text, /当前待审核/)
  assert.match(ai.messages.at(-1).text, /POC 应用测试完成/)
  assert.equal(storage.getItem('leai_scenario_skill_packages_v1'), before)
})

test('one explicit workflow confirmation produces one preview and cannot be replayed', async () => {
  const { ai, id } = fixture(true)
  assert.equal(ai.applyScenarioPackage(id).ok, true)
  const action = confirmationAction(ai)
  assert.ok(action)
  assert.match(ai.messages.at(-1).text, /确认/)
  await ai.runTaskAction(action, 'agent.skills')
  assert.match(ai.messages.at(-1).text, /应用测试完成|应用测试已完成|模拟测试完成/)
  const count = ai.messages.length
  await ai.runTaskAction(action, 'agent.skills')
  assert.equal(ai.messages.length, count)
  assert.equal(confirmationAction(ai), undefined)
})

test('disabling a package while its confirmation is pending cannot produce a successful preview', async () => {
  const { ai, scenario, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai)
  assert.equal(scenario.disablePackage(id, { id: 'other-reviewer', permissions: ['*'] }).ok, true)
  await ai.runTaskAction(action, 'agent.skills')
  assert.doesNotMatch(ai.messages.at(-1).text, /应用测试完成|模拟测试完成/)
  assert.match(ai.messages.at(-1).text, /变化|失效|重新|禁用/)
  assert.equal(confirmationAction(ai), undefined)
})

test('switching accounts expires even a confirmation restored to the original account later', async () => {
  const { ai, app, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai)
  app.user = 'another-account'; app.user = 'application-tester'
  const count = ai.messages.length
  await ai.runTaskAction(action, 'agent.skills')
  assert.equal(ai.messages.length, count)
  assert.equal(confirmationAction(ai), undefined)
})

test('new and restored conversations cannot reuse the old workflow confirmation', async () => {
  const { ai, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai), previous = ai.localConvId
  ai.newConversation()
  await ai.runTaskAction(action, 'agent.skills')
  assert.equal(ai.messages.length, 0)
  ai.restoreConversation(previous)
  const count = ai.messages.length
  await ai.runTaskAction(action, 'agent.skills')
  assert.equal(ai.messages.length, count)
  assert.equal(confirmationAction(ai), undefined)
})

test('cancelling an application removes its confirmation without simulating nodes', async () => {
  const { ai, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const confirm = confirmationAction(ai)
  const cancel = ai.messages.at(-1).actionItems.find(action => action.type === 'scenario_application_cancel')
  assert.ok(cancel)
  await ai.runTaskAction(cancel, 'agent.skills')
  assert.match(ai.messages.at(-1).text, /已取消/)
  const count = ai.messages.length
  await ai.runTaskAction(confirm, 'agent.skills')
  assert.equal(ai.messages.length, count)
})

test('confirmation reads cross-tab persisted state and rejects a newly disabled package', async () => {
  const { ai, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai)
  const state = JSON.parse(storage.getItem('leai_scenario_skill_packages_v1'))
  const item = state.packages.find(item => item.id === id)
  item.status = 'disabled'
  item.onlineStatus = 'disabled'
  storage.setItem('leai_scenario_skill_packages_v1', JSON.stringify(state))
  await ai.runTaskAction(action, 'agent.skills')
  assert.match(ai.messages.at(-1).text, /失效/)
  assert.equal(confirmationAction(ai), undefined)
  assert.equal(ai.applyScenarioPackage(id).ok, false)
})

test('changing a published snapshot in another tab invalidates the previous confirmation', async () => {
  const { ai, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai)
  const state = JSON.parse(storage.getItem('leai_scenario_skill_packages_v1'))
  const item = state.packages.find(item => item.id === id)
  item.version = 'v2.0.0'
  item.publishedSnapshot.version = 'v2.0.0'
  storage.setItem('leai_scenario_skill_packages_v1', JSON.stringify(state))
  await ai.runTaskAction(action, 'agent.skills')
  assert.match(ai.messages.at(-1).text, /失效/)
  assert.doesNotMatch(ai.messages.at(-1).text, /POC 应用测试完成/)
})

test('permission revocation expires pending confirmation immediately', async () => {
  const { ai, app, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai)
  app.permissions = []
  const count = ai.messages.length
  await ai.runTaskAction(action, 'agent.skills')
  assert.equal(ai.messages.length, count)
  assert.equal(confirmationAction(ai), undefined)
  assert.equal(ai.applyScenarioPackage(id).ok, false)
})

test('expired workflow confirmation cannot be used', async () => {
  const { ai, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai), realNow = Date.now
  const later = realNow() + 16 * 60 * 1000
  Date.now = () => later
  try {
    await ai.runTaskAction(action, 'agent.skills')
    assert.match(ai.messages.at(-1).text, /失效/)
    assert.equal(confirmationAction(ai), undefined)
  } finally { Date.now = realNow }
})

test('reloading stored conversation strips confirmation buttons and cannot replay the old action', async () => {
  const { ai, id } = fixture(true)
  ai.applyScenarioPackage(id)
  const action = confirmationAction(ai), conversation = ai.localConvId
  setActivePinia(createPinia())
  useAppStore().user = 'application-tester'
  const restored = useAIStore()
  restored.restoreConversation(conversation)
  assert.equal(confirmationAction(restored), undefined)
  const count = restored.messages.length
  await restored.runTaskAction(action, 'agent.skills')
  assert.equal(restored.messages.length, count)
})

test('applying while the assistant is busy leaves the conversation and pending draft unchanged', () => {
  const { ai, id } = fixture()
  ai.inputText = '我的待发送问题'
  ai.loading = true
  assert.equal(ai.applyScenarioPackage(id).ok, false)
  assert.equal(ai.messages.length, 0)
  assert.equal(ai.inputText, '我的待发送问题')
})

function branchFixture({ confirmation = false, defaultBranch = false, mode = 'first-match' } = {}) {
  const context = fixture(confirmation)
  const state = JSON.parse(storage.getItem('leai_scenario_skill_packages_v1'))
  const item = state.packages.find(item => item.id === context.id)
  for (const record of [item, item.publishedSnapshot].filter(Boolean)) {
    assert.equal(record.steps.length, 3)
    const [source, first, second] = record.steps
    source.predecessorIds = []
    for (const target of [first, second]) {
      delete target.predecessorId
      target.predecessorIds = [source.id]
      target.kind = 'core'; target.required = true; delete target.condition
    }
    delete source.predecessorId
    source.branchDecision = { mode, branches: [
      { targetId: first.id, condition: '需要经营分析' },
      defaultBranch ? { targetId: second.id, condition: '', isDefault: true } : { targetId: second.id, condition: '需要客户跟进' }
    ] }
  }
  storage.setItem('leai_scenario_skill_packages_v1', JSON.stringify(state))
  return { ...context, names: item.steps.map(step => step.name) }
}
const branchActions = ai => ai.messages.at(-1).actionItems.filter(action => action.type === 'scenario_application_branch')
const nodeResult = (ai, name) => ai.messages.at(-1).text.split('\n').find(line => line.startsWith(`- ${name} ·`))

test('application POC first-match selection executes configured order even when conditions are toggled in reverse order', async () => {
  const { ai, id, names } = branchFixture()
  ai.applyScenarioPackage(id)
  assert.match(ai.messages.at(-1).text, /按配置顺序只执行第一个/)
  assert.doesNotMatch(ai.messages.at(-1).text, /POC 应用测试完成/)
  const staleConfirm = confirmationAction(ai)
  await ai.runTaskAction(branchActions(ai)[1], 'agent.skills')
  await ai.runTaskAction(branchActions(ai)[0], 'agent.skills')
  const count = ai.messages.length
  await ai.runTaskAction(staleConfirm, 'agent.skills')
  assert.equal(ai.messages.length, count, 'previous-scope confirmation must expire')
  await ai.runTaskAction(confirmationAction(ai), 'agent.skills')
  assert.match(nodeResult(ai, names[0]), /样例完成/)
  assert.match(nodeResult(ai, names[1]), /样例完成/)
  assert.match(nodeResult(ai, names[2]), /未执行/)
})

test('application POC selects default only when no ordinary condition is matched', async () => {
  const { ai, id, names } = branchFixture({ defaultBranch: true })
  ai.applyScenarioPackage(id)
  assert.equal(branchActions(ai).length, 1, 'default is not manually selectable')
  await ai.runTaskAction(confirmationAction(ai), 'agent.skills')
  assert.match(nodeResult(ai, names[1]), /未执行/)
  assert.match(nodeResult(ai, names[2]), /样例完成/)
})

test('application POC with no condition match and no default skips both unselected paths', async () => {
  const { ai, id, names } = branchFixture()
  ai.applyScenarioPackage(id)
  await ai.runTaskAction(confirmationAction(ai), 'agent.skills')
  assert.match(nodeResult(ai, names[0]), /样例完成/)
  assert.match(nodeResult(ai, names[1]), /未执行/)
  assert.match(nodeResult(ai, names[2]), /未执行/)
})

test('workflow confirmation applies the current selected branch and leaves package and stored trial unchanged', async () => {
  const { ai, id, names } = branchFixture({ confirmation: true })
  const before = storage.getItem('leai_scenario_skill_packages_v1')
  ai.applyScenarioPackage(id)
  await ai.runTaskAction(branchActions(ai)[1], 'agent.skills')
  assert.equal(confirmationAction(ai).label, '确认并应用测试')
  await ai.runTaskAction(confirmationAction(ai), 'agent.skills')
  assert.match(nodeResult(ai, names[1]), /未执行/)
  assert.match(nodeResult(ai, names[2]), /样例完成/)
  assert.equal(storage.getItem('leai_scenario_skill_packages_v1'), before)
})

test('revoked permissions expire branch selection without producing application output', async () => {
  const { ai, app, id } = branchFixture()
  ai.applyScenarioPackage(id)
  await ai.runTaskAction(branchActions(ai)[0], 'agent.skills')
  const action = confirmationAction(ai), count = ai.messages.length
  app.permissions = []
  await ai.runTaskAction(action, 'agent.skills')
  assert.equal(ai.messages.length, count)
  assert.equal(confirmationAction(ai), undefined)
  assert.doesNotMatch(ai.messages.at(-1).text, /POC 应用测试完成/)
})

test('changing branch order in another tab invalidates the previous application scope', async () => {
  const { ai, id } = branchFixture()
  ai.applyScenarioPackage(id)
  const action = branchActions(ai)[0]
  const state = JSON.parse(storage.getItem('leai_scenario_skill_packages_v1'))
  state.packages[0].publishedSnapshot.steps[0].branchDecision.branches.reverse()
  storage.setItem('leai_scenario_skill_packages_v1', JSON.stringify(state))
  await ai.runTaskAction(action, 'agent.skills')
  assert.match(ai.messages.at(-1).text, /失效/)
  assert.equal(ai.messages.at(-1).actionItems.length, 0)
})

test('cancelling and reapplying clears prior selected branches', async () => {
  const { ai, id } = branchFixture()
  ai.applyScenarioPackage(id)
  await ai.runTaskAction(branchActions(ai)[0], 'agent.skills')
  const staleConfirm = confirmationAction(ai)
  await ai.runTaskAction(ai.messages.at(-1).actionItems.find(action => action.type === 'scenario_application_cancel'), 'agent.skills')
  ai.applyScenarioPackage(id)
  assert.ok(branchActions(ai).every(action => action.label.startsWith('未命中')))
  const count = ai.messages.length
  await ai.runTaskAction(staleConfirm, 'agent.skills')
  assert.equal(ai.messages.length, count)
})

test('restored conversations discard branch selection controls and cannot replay them', async () => {
  const { ai, id } = branchFixture()
  ai.applyScenarioPackage(id)
  const action = branchActions(ai)[0], conversation = ai.localConvId
  ai.newConversation(); ai.restoreConversation(conversation)
  assert.ok(ai.messages.every(message => !(message.actionItems || []).some(item => item.type === 'scenario_application_branch')))
  const count = ai.messages.length
  await ai.runTaskAction(action, 'agent.skills')
  assert.equal(ai.messages.length, count)
})

test('matching a branch rechecks that branch permission rather than reusing the stored successful trial', async () => {
  const { ai, app, scenario, id } = branchFixture()
  const runtime = scenario.applicationPackage(id)
  const forbidden = runtime.steps[1].permissions.skill[0]
  assert.ok(forbidden)
  app.permissions = [...new Set([`scenario-package:${id}:use`, ...runtime.steps.flatMap(step => Object.values(step.permissions).flat())])]
    .filter(permission => permission !== forbidden)
  assert.equal(ai.applyScenarioPackage(id).ok, true, 'entry only evaluates the initially selected scope')
  await ai.runTaskAction(branchActions(ai)[0], 'agent.skills')
  await ai.runTaskAction(confirmationAction(ai), 'agent.skills')
  assert.match(ai.messages.at(-1).text, /当前不能应用|权限|无权|缺少/)
  assert.doesNotMatch(ai.messages.at(-1).text, /POC 应用测试完成/)
})


test('application POC all-match marks both matching branches selected and completes both paths', async () => {
  const { ai, id, names } = branchFixture({ mode: 'all-match' })
  assert.equal(ai.applyScenarioPackage(id).ok, true)
  assert.equal(branchActions(ai).length, 2)
  assert.match(ai.messages.at(-1).text, /全部匹配/)
  await ai.runTaskAction(branchActions(ai)[1], 'agent.skills')
  const staleConfirm = confirmationAction(ai)
  await ai.runTaskAction(branchActions(ai)[0], 'agent.skills')
  const selection = ai.messages.at(-1).text
  for (const name of names.slice(1)) {
    const line = selection.split('\n').find(value => value.startsWith('- ') && value.includes(name))
    assert.ok(line, name)
    assert.match(line, /（本次选择）/)
  }
  const count = ai.messages.length
  await ai.runTaskAction(staleConfirm, 'agent.skills')
  assert.equal(ai.messages.length, count, 'adding a second matched path invalidates previous-scope confirmation')
  await ai.runTaskAction(confirmationAction(ai), 'agent.skills')
  for (const name of names) assert.match(nodeResult(ai, name), /样例完成/)
})
