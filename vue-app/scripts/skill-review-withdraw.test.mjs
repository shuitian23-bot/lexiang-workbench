import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createPinia, setActivePinia } from 'pinia'
import { createSSRApp, nextTick, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter, matchedRouteKey } from 'vue-router'
import * as service from '../src/services/skillCapabilityChanges.js'

const owner = { role: 'pm', user: 'publisher-pm' }
const submitter = { role: 'admin', user: 'revision-admin' }
const stranger = { role: 'admin', user: 'unrelated-admin' }
const submittedAt = '2026-11-11 10:55'
const updatedAt = '2026-11-11 11:00'
const copy = value => JSON.parse(JSON.stringify(value))

const previousStorage = globalThis.localStorage
const storageEntries = new Map()
globalThis.localStorage = {
  getItem: key => storageEntries.get(key) ?? null,
  setItem: (key, value) => storageEntries.set(key, String(value)),
  removeItem: key => storageEntries.delete(key)
}
const cacheDir = await mkdtemp(join(tmpdir(), 'skill-withdraw-test-'))
const root = fileURLToPath(new URL('..', import.meta.url))
const server = await createServer({
  root, configFile: false, envFile: false, cacheDir, plugins: [vue()],
  resolve: { alias: { '@': join(root, 'src') } },
  logLevel: 'silent', server: { middlewareMode: true, hmr: false }
})
after(async () => {
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
  if (previousStorage === undefined) delete globalThis.localStorage
  else globalThis.localStorage = previousStorage
})
const { useSkillHubStore } = await server.ssrLoadModule('/src/stores/skillHub.ts')
const [{ default: View }, { useAppStore }] = await Promise.all([
  server.ssrLoadModule('/src/views/agent/AgentSkillsView.vue'),
  server.ssrLoadModule('/src/stores/app.ts')
])

function reviewItem(overrides = {}) {
  return {
    name: 'sales-owner-review', cnName: '销售查询', platform: 'lexiang',
    desc: '保留提交的业务说明', category: '销售工作台', tags: ['查询'], owner: owner.user,
    version: 'v1.0.0', online: '未发布', onlineStatus: 'unpublished',
    status: 'review', workflowStatus: 'review', statusText: '待审批',
    updated: submittedAt, submittedAt, submittedBy: owner.user, reviewRevision: 7,
    reviewer: 'previous-reviewer', reviewTime: '2026-11-11 10:00', reviewNote: '先前审核说明',
    score: '0.923',
    draft: {
      form: { name: 'sales-owner-review', cnName: '销售查询', menu: '销售工作台', scene: '查订单', input: '订单编号', output: '订单摘要' },
      selectedContextCodes: ['sales.customerOrders'],
      contextBindings: [{ contextId: 'sales.customerOrders', menuPath: '销售工作台 / 客户订单管理', name: '客户订单管理', version: 'cap-2026.11.11' }],
      clarifyMessages: [{ role: 'user', text: '只查询当前授权客户' }],
      summaryItems: [{ label: '范围', text: '当前客户订单' }], summaryUpdated: submittedAt,
      aiTuned: true, evaluationCapabilityVersion: 'cap-2026.11.11', savedAt: submittedAt
    }, ...overrides
  }
}

function updateReview(onlineStatus = 'published') {
  return reviewItem({
    status: onlineStatus, statusText: onlineStatus === 'disabled' ? '已禁用' : '已发布',
    onlineStatus, online: 'v1.0.0', version: 'v1.0.1', editVersion: 'v1.0.1', editStatus: 'review',
    publishedContract: { version: 'v1.0.0', description: '已审核线上描述', input: '旧版输入', output: '旧版结果' },
    capabilityUpdate: {
      ...service.getSeedCapabilityUpdate('product-knowledge'), status: 'processing_with_available',
      pendingUpdates: [{ recordId: 'new-context-2', summary: '后续新变化', changes: [{ id: 'later', after: '新字段' }] }],
      activeUpdateChangeRecordIds: ['current-context-1'], hasDraftEdits: true
    }
  })
}

function withdrawalApi() {
  assert.equal(typeof service.withdrawSkillReview, 'function', '提交者需要专用撤回审核操作，不能用通用状态修改代替')
  return service.withdrawSkillReview
}

function canWithdrawApi() {
  assert.equal(typeof service.canWithdrawSkillReview, 'function', '待审核记录必须有与能力更新状态无关的本人撤回判断')
  return service.canWithdrawSkillReview
}

function fixture(item) {
  setActivePinia(createPinia())
  const store = useSkillHubStore()
  if (item) store.items.unshift(item)
  return store
}

function storeWithdrawal(store) {
  assert.equal(typeof store.withdrawReview, 'function', 'Skill store 必须读取当前审核记录后执行撤回')
  return store.withdrawReview
}

const updateActions = [
  ['none', undefined, ['view']],
  ['ignored', undefined, ['view']],
  ['resolved', undefined, ['view']],
  ['preparing', undefined, ['view_change', 'start_update']],
  ['failed', undefined, ['view_change', 'view_update_error', 'retry_update', 'ignore_update']],
  ['available', undefined, ['view_change', 'start_update', 'ignore_update']],
  ['processing_with_available', undefined, ['view_change', 'continue_update', 'start_update', 'ignore_update']],
  ['processing', undefined, ['view_change', 'view']],
  ['processing', { kind: 'initial', status: 'generating' }, ['view_change', 'start_update']],
  ['processing_with_available', { kind: 'additional_change', status: 'failed' }, ['view_change', 'view_update_error', 'retry_update']]
]

for (const [status, task, expectedOtherActions] of updateActions) {
  test(`待审核本人在能力状态 ${status}${task ? `/${task.kind}/${task.status}` : ''} 仍可撤回，保留既有操作`, () => {
    const item = reviewItem({ capabilityUpdate: { ...service.getSeedCapabilityUpdate('product-knowledge'), status, ...(task ? { task } : {}) } })
    const actions = service.resolveSkillHubAllowedActions(item, owner)
    assert.equal(actions.filter(action => action.code === 'withdraw_review' && action.enabled).length, 1)
    assert.deepEqual(actions.filter(action => action.code !== 'withdraw_review').map(action => action.code), expectedOtherActions)
    assert.equal(service.resolveSkillHubAllowedActions(item, stranger).some(action => action.code === 'withdraw_review'), false)
    if (status === 'preparing' || task?.status === 'generating') {
      assert.equal(actions.find(action => action.code === 'start_update').enabled, false)
    }
  })
}

test('本轮代提交管理员与原负责人都能撤回，无关管理员不能撤回', () => {
  const item = reviewItem({ submittedBy: submitter.user })
  const allowed = canWithdrawApi()
  assert.equal(allowed(item, owner), true)
  assert.equal(allowed(item, submitter), true)
  assert.equal(allowed(item, stranger), false)
  assert.ok(service.resolveSkillHubAllowedActions(item, submitter).some(action => action.code === 'withdraw_review' && action.enabled))
  assert.equal(service.resolveSkillHubAllowedActions(item, stranger).some(action => action.code === 'withdraw_review'), false)
})

for (const status of ['draft', 'approved', 'rejected', 'published', 'disabled']) {
  test(`${status} 不是待审核，任何本人身份均不能撤回`, () => {
    const item = reviewItem({ status, workflowStatus: status, submittedBy: submitter.user })
    const allowed = canWithdrawApi()
    assert.equal(allowed(item, owner), false)
    assert.equal(allowed(item, submitter), false)
    assert.equal(service.resolveSkillHubAllowedActions(item, owner).some(action => action.code === 'withdraw_review'), false)
    const before = copy(item)
    assert.throws(() => withdrawalApi()(item, owner, 7, updatedAt), /待审|审核|状态/)
    assert.deepEqual(copy(item), before)
  })
}

test('空账号、空负责人及不存在的审核不能获得撤回资格', () => {
  const allowed = canWithdrawApi()
  assert.equal(allowed(undefined, owner), false)
  assert.equal(allowed(reviewItem(), undefined), false)
  assert.equal(allowed(reviewItem(), { role: 'pm', user: '' }), false)
  assert.equal(allowed(reviewItem({ owner: '  ', submittedBy: '' }), { role: 'pm', user: '  ' }), false)
})

test('普通审核撤回回到完整草稿，保留评分与草稿内容并清理当前审核身份', () => {
  const current = reviewItem()
  const before = copy(current)
  const result = withdrawalApi()(current, owner, 7, updatedAt)
  assert.notEqual(result, current)
  assert.equal(result.status, 'draft')
  assert.equal(result.workflowStatus, 'draft')
  assert.equal(result.reviewRevision, 8)
  assert.equal(result.updated, updatedAt)
  assert.equal(result.owner, 'publisher-pm')
  assert.equal(result.score, '0.923')
  assert.equal(result.version, 'v1.0.0')
  assert.equal(result.online, '未发布')
  assert.equal(result.onlineStatus, 'unpublished')
  assert.deepEqual(result.draft, before.draft)
  for (const field of ['submittedAt', 'submittedBy', 'reviewer', 'reviewTime']) assert.equal(result[field], undefined)
  assert.deepEqual(copy(current), before)
  result.draft.form.scene = '撤回后的编辑'
  result.tags.push('新标签')
  assert.equal(current.draft.form.scene, '查订单')
  assert.deepEqual(current.tags, ['查询'])
})

for (const onlineStatus of ['published', 'disabled']) {
  test(`更新候选撤回保留 ${onlineStatus} 线上版本、发布快照与后续能力变化`, () => {
    const current = updateReview(onlineStatus)
    const before = copy(current)
    const result = withdrawalApi()(current, owner, 7, updatedAt)
    assert.equal(result.workflowStatus, 'draft')
    assert.equal(result.editStatus, 'draft')
    assert.equal(result.editVersion, 'v1.0.1')
    assert.equal(result.version, 'v1.0.1')
    assert.equal(result.status, onlineStatus)
    assert.equal(result.onlineStatus, onlineStatus)
    assert.equal(result.online, 'v1.0.0')
    assert.deepEqual(result.publishedContract, { version: 'v1.0.0', description: '已审核线上描述', input: '旧版输入', output: '旧版结果' })
    assert.deepEqual(result.capabilityUpdate, before.capabilityUpdate)
    assert.deepEqual(result.draft, before.draft)
    assert.equal(result.score, '0.923')
    assert.deepEqual(copy(current), before)
    result.publishedContract.description = '编辑新说明'
    result.capabilityUpdate.pendingUpdates[0].changes[0].after = '编辑后续变化'
    assert.equal(current.publishedContract.description, '已审核线上描述')
    assert.equal(current.capabilityUpdate.pendingUpdates[0].changes[0].after, '新字段')
  })
}

test('无权撤回及重复撤回不会修改当前记录', () => {
  const current = reviewItem()
  const before = copy(current)
  const withdraw = withdrawalApi()
  assert.throws(() => withdraw(current, stranger, 7, updatedAt), /本人|负责人|提交|权限|无权/)
  assert.deepEqual(copy(current), before)
  const result = withdraw(current, owner, 7, updatedAt)
  const withdrawn = copy(result)
  assert.throws(() => withdraw(result, owner, 8, updatedAt), /待审|审核|状态/)
  assert.deepEqual(copy(result), withdrawn)
})

for (const revision of [undefined, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '7', Number.MAX_SAFE_INTEGER + 1, 6, 8]) {
  test(`无效或旧审核轮次 ${String(revision)} 拒绝且不改变记录`, () => {
    const current = reviewItem()
    const before = copy(current)
    const withdraw = withdrawalApi()
    assert.throws(() => withdraw(current, owner, revision, updatedAt), /版本|轮次|更新|失效|过期|提交/)
    assert.deepEqual(copy(current), before)
  })
}

test('旧记录没有审核轮次时按第零轮撤回', () => {
  const current = reviewItem()
  delete current.reviewRevision
  const result = withdrawalApi()(current, owner, 0, updatedAt)
  assert.equal(result.workflowStatus, 'draft')
  assert.equal(result.reviewRevision, 1)
})

test('扫描中的申请撤回后，即使扫描失败也不能恢复成旧的待审核申请', () => {
  const current = reviewItem({ capabilityUpdate: service.getSeedCapabilityUpdate('product-knowledge') })
  const scanning = service.beginCapabilityUpdate(current, updatedAt)
  assert.equal(scanning.workflowStatus, 'review')
  assert.equal(scanning.capabilityUpdate.task.rollback.workflowStatus, 'review')
  const store = fixture(scanning)
  storeWithdrawal(store)(current.name, owner, 7)
  store.failCapabilityUpdate(current.name, '扫描超时')
  const failed = store.findSkill(current.name)
  assert.equal(failed.workflowStatus, 'draft')
  assert.equal(failed.editStatus, 'draft')
  assert.equal(failed.reviewRevision, 8)
  assert.equal(failed.submittedAt, undefined)
  assert.equal(failed.submittedBy, undefined)
  assert.equal(store.allowedActionsFor(failed, owner).some(action => action.code === 'withdraw_review'), false)
})

test('真实 store 只按名称读取当前记录，不信任调用前保存的旧对象', () => {
  const old = reviewItem()
  const store = fixture(copy(old))
  const withdraw = storeWithdrawal(store)
  store.updateStatus(store.findSkill(old.name), 'approved', stranger.user)
  const approved = copy(store.findSkill(old.name))
  assert.throws(() => withdraw(old.name, owner, old.reviewRevision), /待审|审核|状态/)
  assert.deepEqual(copy(store.findSkill(old.name)), approved)
  assert.throws(() => withdraw('missing-skill', owner, 0), /不存在|未找到/)
  assert.deepEqual(copy(store.findSkill(old.name)), approved)
})

test('真实 store 拒绝其他人或错误轮次直接撤回，不修改草稿及其他记录', () => {
  const current = updateReview('disabled')
  const store = fixture(current)
  const before = copy(store.items)
  const withdraw = storeWithdrawal(store)
  assert.throws(() => withdraw(current.name, stranger, 7), /本人|负责人|提交|权限|无权/)
  assert.deepEqual(copy(store.items), before)
  assert.throws(() => withdraw(current.name, owner, 6), /版本|轮次|更新|失效|过期|提交/)
  assert.deepEqual(copy(store.items), before)
  withdraw(current.name, owner, 7)
  const result = store.findSkill(current.name)
  assert.equal(result.workflowStatus, 'draft')
  assert.equal(result.editStatus, 'draft')
  assert.equal(result.onlineStatus, 'disabled')
  assert.deepEqual(copy(result.draft), before[0].draft)
  assert.deepEqual(copy(result.publishedContract), before[0].publishedContract)
  assert.deepEqual(copy(store.items.slice(1)), before.slice(1))
})

function submissionPayload(overrides = {}) {
  return {
    name: 'new-submitted-skill', cnName: '本轮提审', desc: '完整审核草稿',
    category: '销售工作台', owner: owner.user, score: '0.923',
    draft: reviewItem().draft, actor: owner, ...overrides
  }
}

test('真实创建与重新提审记录本轮提交人，保留原负责人并递增审核轮次', () => {
  const store = fixture()
  const submitted = store.upsertSubmittedSkill(submissionPayload())
  assert.equal(submitted.owner, owner.user)
  assert.equal(submitted.submittedBy, owner.user)
  assert.equal(submitted.reviewRevision, 1)
  assert.equal(submitted.workflowStatus, 'review')
  assert.equal(submitted.submittedAt, submitted.updated)
})

test('真实能力更新由管理员代提交，提交人有撤回权但所有者不变', () => {
  const current = updateReview()
  current.capabilityUpdate.status = 'processing'
  current.workflowStatus = 'draft'
  current.editStatus = 'draft'
  const store = fixture(current)
  const submitted = store.upsertSubmittedSkill(submissionPayload({ name: current.name, owner: 'forged-new-owner', actor: submitter }))
  assert.equal(submitted.owner, owner.user)
  assert.equal(submitted.submittedBy, submitter.user)
  assert.equal(submitted.reviewRevision, 8)
  assert.equal(submitted.workflowStatus, 'review')
  assert.equal(submitted.online, 'v1.0.0')
  assert.equal(submitted.onlineStatus, 'published')
  assert.equal(store.allowedActionsFor(submitted, submitter).some(action => action.code === 'withdraw_review'), true)
  storeWithdrawal(store)(submitted.name, submitter, 8)
  assert.equal(store.findSkill(submitted.name).workflowStatus, 'draft')
  assert.equal(store.findSkill(submitted.name).owner, owner.user)
  assert.equal(store.findSkill(submitted.name).online, 'v1.0.0')
})

test('现有通用重新提审入口也记录实际操作者及新轮次', () => {
  const current = reviewItem({ status: 'rejected', workflowStatus: 'rejected' })
  const store = fixture(current)
  store.updateStatus(store.findSkill(current.name), 'review', owner.user)
  assert.equal(store.findSkill(current.name).submittedBy, owner.user)
  assert.equal(store.findSkill(current.name).reviewRevision, 8)
  assert.equal(store.findSkill(current.name).reviewer, undefined)
  assert.equal(store.findSkill(current.name).reviewTime, undefined)
})

test('同分钟撤回再提交仍拒绝旧轮次，不能用相同时间戳撤回另一轮', () => {
  const OriginalDate = globalThis.Date
  globalThis.Date = class FixedDate extends OriginalDate {
    constructor(...args) { super(...(args.length ? args : ['2026-11-11T03:00:30.000Z'])) }
    static now() { return OriginalDate.parse('2026-11-11T03:00:30.000Z') }
  }
  try {
    const store = fixture()
    const first = store.upsertSubmittedSkill(submissionPayload())
    const firstRound = first.reviewRevision
    assert.equal(firstRound, 1)
    const firstSubmittedAt = first.submittedAt
    const withdraw = storeWithdrawal(store)
    withdraw(first.name, owner, firstRound)
    assert.equal(store.findSkill(first.name).reviewRevision, 2)
    store.upsertSubmittedSkill(submissionPayload())
    const second = copy(store.findSkill(first.name))
    assert.equal(second.reviewRevision, 3)
    assert.equal(second.submittedAt, firstSubmittedAt)
    assert.throws(() => withdraw(first.name, owner, firstRound), /版本|轮次|更新|失效|过期|提交/)
    assert.deepEqual(copy(store.findSkill(first.name)), second)
    withdraw(first.name, owner, 3)
    assert.equal(store.findSkill(first.name).workflowStatus, 'draft')
    assert.equal(store.findSkill(first.name).reviewRevision, 4)
    const after = copy(store.findSkill(first.name))
    assert.throws(() => withdraw(first.name, owner, 4), /待审|审核|状态/)
    assert.deepEqual(copy(store.findSkill(first.name)), after)
  } finally {
    globalThis.Date = OriginalDate
  }
})

async function viewFixture({ actor = owner, item = reviewItem() } = {}) {
  storageEntries.clear()
  const pinia = createPinia()
  setActivePinia(pinia)
  const account = useAppStore()
  account.user = actor.user
  account.permissions = actor.role === 'admin' ? ['*'] : ['agent.skills']
  account.role = actor.role === 'admin' ? '管理员' : '工作台用户'
  const notices = []
  account.notify = message => notices.push(message)
  const hub = useSkillHubStore()
  hub.items.unshift(item)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/agent/skills', component: { template: '<div />' } }]
  })
  await router.push('/agent/skills')
  let state
  const app = createSSRApp({ ...View, setup(props, context) {
    state = View.setup(props, context)
    return state
  } })
  app.use(pinia)
  app.use(router)
  app.provide(matchedRouteKey, shallowRef(router.currentRoute.value.matched[0]))
  await renderToString(app)
  await nextTick()
  async function renderCurrent() {
    const current = createSSRApp({ ...View, setup() { return state } })
    current.use(pinia)
    current.use(router)
    current.provide(matchedRouteKey, shallowRef(router.currentRoute.value.matched[0]))
    const context = {}
    const html = await renderToString(current, context)
    return html + (context.teleports?.body || '')
  }
  return { state, hub, account, notices, renderCurrent, record: hub.findSkill(item.name) }
}

test('真实 SkillHub 点击本人撤回先展示确认弹框，不立即改变审核记录', async () => {
  const current = await viewFixture()
  const before = copy(current.record)
  current.state.handleAction(current.record, 'withdraw_review')
  const html = await current.renderCurrent()
  assert.match(html, /role="dialog" aria-label="确认撤回审核申请"/)
  assert.match(html, />确认撤回<\/button>/)
  assert.match(html, /保留已填写内容和评估结果/)
  assert.deepEqual(copy(current.hub.findSkill(current.record.name)), before)
})

test('真实 SkillHub 取消撤回关闭弹框，完整申请和审核轮次不变', async () => {
  const current = await viewFixture()
  const before = copy(current.record)
  current.state.handleAction(current.record, 'withdraw_review')
  current.state.closeConfirm()
  const html = await current.renderCurrent()
  assert.doesNotMatch(html, /role="dialog" aria-label="确认撤回审核申请"/)
  assert.deepEqual(copy(current.hub.findSkill(current.record.name)), before)
})

test('真实 SkillHub 确认撤回回草稿并显示可继续编辑的成功提示', async () => {
  const current = await viewFixture()
  const before = copy(current.record.draft)
  current.state.handleAction(current.record, 'withdraw_review')
  current.state.confirmAction()
  const item = current.hub.findSkill(current.record.name)
  assert.equal(item.workflowStatus, 'draft')
  assert.equal(item.reviewRevision, 8)
  assert.deepEqual(copy(item.draft), before)
  assert.match(current.notices.at(-1), /已撤回到草稿.*继续编辑.*重新提交审核/)
  const html = await current.renderCurrent()
  assert.doesNotMatch(html, /role="dialog" aria-label="确认撤回审核申请"/)
  const ownRow = [...html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)].find(match => match[0].includes('sales-owner-review'))?.[0]
  assert.ok(ownRow, '撤回后仍在列表保留原 Skill')
  assert.match(ownRow, /data-status="draft"/)
  assert.match(ownRow, />编辑<\/button>/)
})

test('真实 SkillHub 撤回弹框打开后已先审批，确认显示错误并保留审批结果', async () => {
  const current = await viewFixture()
  current.state.handleAction(current.record, 'withdraw_review')
  current.hub.updateStatus(current.record, 'approved', stranger.user)
  const approved = copy(current.hub.findSkill(current.record.name))
  current.state.confirmAction()
  assert.deepEqual(copy(current.hub.findSkill(current.record.name)), approved)
  assert.equal(current.hub.findSkill(current.record.name).workflowStatus, 'approved')
  const html = await current.renderCurrent()
  assert.match(html, /role="dialog" aria-label="确认撤回审核申请"/)
  assert.match(html, /role="alert"[^>]*>[^<]*状态或权限已更新/)
})

test('真实 SkillHub 旧审批和驳回弹框不能处理同分钟撤回再提交的新轮次', async () => {
  const OriginalDate = globalThis.Date
  globalThis.Date = class FixedDate extends OriginalDate {
    constructor(...args) { super(...(args.length ? args : ['2026-11-11T03:00:30.000Z'])) }
    static now() { return OriginalDate.parse('2026-11-11T03:00:30.000Z') }
  }
  try {
    for (const action of ['approve', 'reject']) {
      const item = reviewItem({ submittedAt: updatedAt, updated: updatedAt })
      const current = await viewFixture({ actor: stranger, item })
      current.state.handleAction(current.record, action)
      const first = copy(current.hub.findSkill(current.record.name))
      current.hub.withdrawReview(first.name, owner, first.reviewRevision)
      current.hub.upsertSubmittedSkill(submissionPayload({ name: first.name }))
      const submitted = copy(current.hub.findSkill(first.name))
      assert.equal(submitted.reviewRevision, 9)
      assert.equal(submitted.submittedAt, first.submittedAt)
      current.state.confirmAction()
      assert.deepEqual(copy(current.hub.findSkill(first.name)), submitted)
      assert.equal(current.hub.findSkill(first.name).workflowStatus, 'review')
      const html = await current.renderCurrent()
      assert.match(html, /role="alert"[^>]*>[^<]*状态或权限已更新/)
    }
  } finally {
    globalThis.Date = OriginalDate
  }
})

test('真实 SkillHub 撤回弹框打开后切换其他用户或退出登录，确认都拒绝', async () => {
  for (const nextUser of [stranger.user, '']) {
    const current = await viewFixture(nextUser === '' ? {
      actor: { role: 'admin', user: 'admin' },
      item: reviewItem({ owner: 'admin', submittedBy: 'admin' })
    } : {})
    current.state.handleAction(current.record, 'withdraw_review')
    const before = copy(current.record)
    current.account.user = nextUser
    current.account.permissions = ['*']
    await nextTick()
    current.state.confirmAction()
    assert.deepEqual(copy(current.hub.findSkill(current.record.name)), before)
    const html = await current.renderCurrent()
    assert.match(html, /role="alert"[^>]*>[^<]*状态或权限已更新/)
  }
})
