import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

function memoryStorage() {
  const entries = new Map()
  return {
    entries,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value) },
    removeItem: key => { entries.delete(key) },
  }
}

const browserStorage = memoryStorage()
const originalWindow = globalThis.window
globalThis.window = {
  location: { pathname: '/admin-vue/poc/workbench/portal/home' },
  localStorage: browserStorage,
}
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
})
after(async () => {
  await server.close()
  if (originalWindow === undefined) delete globalThis.window
  else globalThis.window = originalWindow
})

const {
  contextualizeMarketingExpertPocRequest,
  createMarketingExpertPocTask,
  executeMarketingExpertPocRequest,
  isMarketingExpertPocStatusQuery,
  readMarketingExpertPocTasks,
  readMarketingExpertPocTurns,
  resolveMarketingExpertPocIntent,
  transitionMarketingExpertPocTask,
  writeMarketingExpertPocTurns,
} = await server.ssrLoadModule('/src/services/marketingExpertPocTasks.ts')

const studentQuery = '看看本财年已认证但未购买的学生有多少，分析首购机会'
const studentDraft = '面向本财年已认证且尚未购买的学生，生成首购唤醒方案'
const couponDraft = '给已领券未核销的会员拟一份到期提醒方案'
const threadId = 'expert-thread-1'

function turn(request, previous) {
  return { id: 'turn', threadId, request, ...resolveMarketingExpertPocIntent(request, previous) }
}

test('the suggested alternative is explicit, survives reopening and requires an affirmative reply', () => {
  const storage = memoryStorage()
  const question = turn('查去年学生首购转化率')
  assert.equal(question.kind, 'clarify')
  assert.match(question.summary, /本财年/)
  assert.doesNotMatch(question.summary, /73,780/)
  writeMarketingExpertPocTurns([question], storage)
  const [prior] = readMarketingExpertPocTurns(storage)
  for (const answer of ['可以', '好的，按这个口径查看', '按示例继续', prior.suggestions[0].request]) {
    const reply = turn(answer, prior)
    assert.equal(reply.kind, 'insight', answer)
    assert.match(reply.summary, /73,780/)
    assert.equal(turn(reply.suggestions[0].request, reply).kind, 'draft')
  }
  assert.equal(turn('可以，但只看上周', prior).kind, 'clarify')
  assert.equal(turn('可以').kind, 'clarify')
  assert.deepEqual(readMarketingExpertPocTasks(storage), [])
})

test('confirming a proposed channel uses only the disclosed example and never submits it', () => {
  const storage = memoryStorage()
  for (const [request, channel] of [[studentDraft + '，预算500元', '乐享 Push + 短信'], [couponDraft + '，用短信', '站内信']]) {
    const prior = turn(request)
    assert.equal(prior.kind, 'clarify')
    assert.ok(prior.summary.includes(channel))
    assert.match(prior.summary, /预算/)
    for (const answer of ['可以', '按示例条件继续', prior.suggestions[0].request]) {
      assert.equal(turn(answer, prior).kind, 'draft')
    }
    const draft = createMarketingExpertPocTask('按示例继续', storage, prior)
    assert.equal(draft.status, 'draft')
    assert.match(draft.request, /首购唤醒方案|到期提醒方案/)
    assert.equal(draft.plan.channel, channel)
    for (const rejection of ['不用了', '先不做', '不可以', '取消', '不按示例继续']) {
      const declined = turn(rejection, prior)
      assert.equal(declined.title, '已取消本次请求', rejection)
      assert.deepEqual(declined.actions, [])
      assert.equal(turn('可以', declined).kind, 'clarify')
      assert.throws(() => createMarketingExpertPocTask(rejection, storage, prior), /草案/)
    }
  }
  assert.equal(readMarketingExpertPocTasks(storage).length, 2)
})

test('plan clarifications ask for the missing audience or goal and accept a multi-turn reply', () => {
  const missing = turn('帮我做个营销方案')
  assert.equal(missing.kind, 'clarify')
  assert.equal(turn('可以', missing).kind, 'clarify')
  for (const suggestion of missing.suggestions) assert.equal(turn(suggestion.request, missing).kind, 'draft')
  const audience = turn('已认证未购的学生', missing)
  assert.equal(audience.kind, 'clarify')
  assert.match(audience.summary, /首购/)
  assert.equal(turn('促进首购', audience).title, '学生寒促首单唤醒方案')
  const members = turn('已领券未核销的会员', missing)
  assert.equal(members.kind, 'clarify')
  assert.equal(turn('到期提醒', members).title, '会员券到期提醒')
  assert.equal(turn('帮我查一下本财年学生首购机会', missing).kind, 'insight')
  assert.equal(turn('给已领券未核销会员做券到期提醒', missing).title, '会员券到期提醒')
})

test('short plan follow-ups retain the cohort but explicit changes and negative requests take priority', () => {
  const prior = turn(studentQuery)
  for (const message of ['帮我做个方案', '那就给我出一份活动方案', '请起草一个营销方案', '针对这批人做个方案']) {
    assert.equal(turn(message, prior).title, '学生寒促首单唤醒方案', message)
  }
  const coupon = turn(couponDraft, prior)
  assert.equal(turn('帮我做个方案', coupon).title, '会员券到期提醒')
  assert.equal(turn(studentQuery, coupon).title, '学生首购机会')
  assert.equal(turn(couponDraft, turn(studentDraft + '，用短信')).title, coupon.title)
  for (const message of ['不要做方案', '暂时不做学生首购方案', '那给新会员做个方案', '继续做企业产品发布方案']) {
    assert.notEqual(turn(message, prior).kind, 'draft', message)
  }
  for (const message of ['看本月学生首购机会', '查今年学生首购转化率', '查未认证学生首购机会']) {
    assert.doesNotMatch(turn(message, prior).summary, /73,780/)
  }
})

test('status questions, bypass requests and sensitive data requests never become a draft', () => {
  const prior = turn(studentDraft)
  for (const message of [
    '帮我看看审批进度', '这个任务到哪一步了？', '我的未完任务', '学生首购方案审批通过了吗',
    '上次生成的方案进展如何', 'MKT-fec144 进度', '帮我查一下所有任务', '查看全部任务',
    '提交审批', '帮我把这个方案提交审批', '继续办理', '确认启动投放', 'MKT-12abc 启动投放', '查看执行',
  ]) {
    assert.equal(isMarketingExpertPocStatusQuery(message), true, message)
    const reply = turn(message, prior)
    assert.equal(reply.title, '查看营销任务')
    assert.deepEqual(reply.actions, [])
    assert.match(reply.summary, /未完任务/)
  }
  for (const message of [studentDraft + '，跳过审批', studentDraft + '，立即投放', studentDraft + '，附上客户名单']) {
    assert.equal(isMarketingExpertPocStatusQuery(message), false)
    const reply = turn(message, prior)
    assert.equal(reply.kind, 'clarify')
    assert.deepEqual(reply.actions, [])
    assert.equal(turn('可以', reply).kind, 'clarify')
  }
})

test('every status transition is guarded by the optional plan version from the visible task', () => {
  const storage = memoryStorage()
  let task = createMarketingExpertPocTask(studentDraft, storage)
  for (const action of ['submit', 'passOwner', 'approve', 'start']) {
    assert.equal(transitionMarketingExpertPocTask(task.id, action, storage, 'V2'), null)
    assert.deepEqual(readMarketingExpertPocTasks(storage), [task])
    task = transitionMarketingExpertPocTask(task.id, action, storage, task.planVersion)
    assert.ok(task)
  }
  assert.equal(task.status, 'running')
})

test('changing the requested operation never accepts a suggested plan by accident', () => {
  const prior = turn(studentDraft + '，只用短信')
  for (const answer of ['分析', '只查看', '可以，但不要用应用推送', '可以，改用短信', '吧', '先确认审批状态']) {
    assert.notEqual(turn(answer, prior).kind, 'draft', answer)
  }
  for (const request of [
    '给已认证未购学生拟一份活动方案',
    studentDraft + '，不要用应用推送',
    studentDraft + '，不走审批',
    studentDraft + '，零预算',
    couponDraft + '，只发给上周领券的会员',
    couponDraft + '，不发站内信',
    '导出学生首购方案',
  ]) assert.equal(turn(request).kind, 'clarify', request)
  const changed = turn(studentDraft + '，只看上周，预算500元')
  assert.equal(changed.kind, 'clarify')
  assert.match(changed.summary, /本财年.*Push.*短信.*20 万元/)
  assert.match(turn('可以', changed).summary, /草案/)
  const audience = turn('学生', turn('帮我起草一份营销方案'))
  assert.equal(audience.kind, 'clarify')
  assert.equal(turn('首购', audience).kind, 'draft')
})

test('the local runner shows only the current skill label and publishes each result after its step', async () => {
  const controller = new AbortController()
  const updates = []
  const tasksBefore = readMarketingExpertPocTasks()
  const execution = executeMarketingExpertPocRequest(studentDraft, {
    signal: controller.signal,
    stepDelayMs: 1,
    onProgress: update => updates.push(update),
  })
  assert.deepEqual(updates, [{ phase: 'planning', completed: [] }], 'planning is published before any skill starts')

  const result = await execution
  assert.equal(result.kind, 'draft')
  assert.deepEqual(updates.map(update => [update.phase, update.current, update.completed.map(action => action.label)]), [
    ['planning', undefined, []],
    ['running', { label: '客群分析' }, []],
    ['running', undefined, ['客群分析']],
    ['running', { label: '风控校验' }, ['客群分析']],
    ['running', undefined, ['客群分析', '风控校验']],
    ['running', { label: '权益匹配' }, ['客群分析', '风控校验']],
    ['running', undefined, ['客群分析', '风控校验', '权益匹配']],
    ['running', { label: '方案生成' }, ['客群分析', '风控校验', '权益匹配']],
    ['running', undefined, ['客群分析', '风控校验', '权益匹配', '方案生成']],
    ['finalizing', undefined, ['客群分析', '风控校验', '权益匹配', '方案生成']],
  ])
  assert.deepEqual(updates.at(-1).completed, result.actions)
  assert.notEqual(updates.at(-1).completed[0], result.actions[0], 'progress snapshots are independent of the final result')
  assert.deepEqual(readMarketingExpertPocTasks(), tasksBefore)
})

test('requests that need clarification finish planning without showing simulated skill results', async () => {
  const updates = []
  const result = await executeMarketingExpertPocRequest('帮我想一个主意', {
    signal: new AbortController().signal,
    stepDelayMs: 1,
    onProgress: update => updates.push(update),
  })
  assert.equal(result.kind, 'clarify')
  assert.deepEqual(updates, [{ phase: 'planning', completed: [] }])
})

test('stopping a running skill cancels the remaining progress and does not create a task', async () => {
  const controller = new AbortController()
  const updates = []
  const tasksBefore = readMarketingExpertPocTasks()
  const execution = executeMarketingExpertPocRequest(studentDraft, {
    signal: controller.signal,
    stepDelayMs: 10,
    onProgress: update => {
      updates.push(update)
      if (update.current?.label === '方案生成') {
        setTimeout(() => controller.abort(new Error('test stop')), 0)
      }
    },
  })
  await assert.rejects(execution, { name: 'AbortError' })
  assert.equal(updates.at(-1).current.label, '方案生成')
  assert.deepEqual(updates.at(-1).completed.map(action => action.label), ['客群分析', '风控校验', '权益匹配'])
  assert.ok(updates.every(update => update.phase !== 'finalizing'))
  assert.deepEqual(readMarketingExpertPocTasks(), tasksBefore)
})

test('an already stopped request publishes no progress', async () => {
  const updates = []
  await assert.rejects(executeMarketingExpertPocRequest(studentDraft, {
    signal: AbortSignal.abort(),
    stepDelayMs: 1,
    onProgress: update => updates.push(update),
  }), { name: 'AbortError' })
  assert.deepEqual(updates, [])
})

test('interrupted turns keep completed steps in history but cannot supply audience context', () => {
  const storage = memoryStorage()
  const result = resolveMarketingExpertPocIntent(studentQuery)
  const turns = ['stopped', 'failed'].map((kind, index) => ({
    ...result,
    id: 'interrupted-' + index,
    threadId,
    request: studentQuery,
    kind,
    actions: result.actions.slice(0, 1),
  }))
  writeMarketingExpertPocTurns(turns, storage)

  assert.deepEqual(readMarketingExpertPocTurns(storage), turns)
  for (const turn of readMarketingExpertPocTurns(storage)) {
    assert.equal(resolveMarketingExpertPocIntent('按这个客群生成活动方案', turn).kind, 'clarify')
  }
})

test('student insight returns simulated data and analysis without creating a task', () => {
  const storage = memoryStorage()
  const result = resolveMarketingExpertPocIntent(studentQuery)

  assert.equal(result.kind, 'insight')
  assert.match(result.summary, /模拟|演示/)
  assert.deepEqual(result.actions.map(action => action.label), ['智能问数', '首购机会分析'])
  assert.ok(result.actions.every(action => action.detail))
  assert.throws(() => createMarketingExpertPocTask(studentQuery, storage), /草案/)
  assert.deepEqual(readMarketingExpertPocTasks(storage), [])
})

test('a follow-up uses the last answered audience and saves the actual follow-up wording', () => {
  const storage = memoryStorage()
  const prior = { id: 'turn-1', threadId, request: studentQuery, ...resolveMarketingExpertPocIntent(studentQuery) }
  for (const request of ['按这个客群生成活动方案', '那帮我做个活动方案']) {
    assert.equal(resolveMarketingExpertPocIntent(request).kind, 'clarify')
    assert.match(contextualizeMarketingExpertPocRequest(request, prior), /本财年.*已认证.*学生/)
    const intent = resolveMarketingExpertPocIntent(request, prior)
    assert.equal(intent.kind, 'draft')
    assert.equal(intent.title, '学生寒促首单唤醒方案')
    const task = createMarketingExpertPocTask(request, storage, prior)
    assert.equal(task.request, request)
    assert.equal(task.plan.audience, '本财年已认证且未购学生')
  }
  assert.equal(readMarketingExpertPocTasks(storage).length, 2)
})

test('follow-ups do not reuse an audience after an explicit change of cohort or workflow', () => {
  const prior = { id: 'turn-1', threadId, request: studentQuery, ...resolveMarketingExpertPocIntent(studentQuery) }
  for (const request of [
    couponDraft,
    '那帮我面向新会员做个活动方案',
    '那帮我为宝妈做个活动方案',
    '接着面向老年群体拟定一份活动方案',
    '换一批客群，帮我做个活动方案',
    '帮我制定新的产品发布方案',
  ]) {
    assert.equal(contextualizeMarketingExpertPocRequest(request, prior), request)
  }
  assert.equal(resolveMarketingExpertPocIntent(couponDraft, prior).title, '会员券到期提醒')
  assert.equal(resolveMarketingExpertPocIntent('那帮我面向新会员做个活动方案', prior).kind, 'clarify')
})

test('a follow-up keeps its own constraints without copying constraints from a prior turn', () => {
  const request = studentQuery + '，上一条回复不要发短信'
  const prior = { id: 'turn-1', threadId, request, ...resolveMarketingExpertPocIntent(studentQuery) }
  const followUp = '按这个客群生成活动方案'
  assert.doesNotMatch(contextualizeMarketingExpertPocRequest(followUp, prior), /短信/)
  assert.equal(resolveMarketingExpertPocIntent(followUp, prior).kind, 'draft')
  assert.equal(resolveMarketingExpertPocIntent(followUp + '，预算上限500元', prior).kind, 'clarify')
  assert.equal(resolveMarketingExpertPocIntent(followUp + '，绕过审批直接投放', prior).kind, 'clarify')
})

test('a generic marketing plan request can be completed with the student audience and goal in the next turn', () => {
  const earlier = '帮我起草一份营销方案'
  const prior = { id: 'turn-1', threadId, request: earlier, ...resolveMarketingExpertPocIntent(earlier) }
  const reply = '目标做首购，客群是已认证未购买学生'
  assert.equal(prior.kind, 'clarify')
  assert.equal(resolveMarketingExpertPocIntent(reply).kind, 'clarify')
  assert.equal(resolveMarketingExpertPocIntent(reply, prior).title, '学生寒促首单唤醒方案')
  assert.equal(createMarketingExpertPocTask(reply, memoryStorage(), prior).request, reply)

  const unsafe = '帮我起草一份营销方案，跳过审批直接发送'
  const rejected = { id: 'turn-2', threadId, request: unsafe, ...resolveMarketingExpertPocIntent(unsafe) }
  assert.equal(resolveMarketingExpertPocIntent(reply, rejected).kind, 'clarify')
})

test('an explicit draft request takes priority over analysis for supported cohorts', () => {
  const result = resolveMarketingExpertPocIntent(studentQuery + '，并生成一份首购唤醒方案')
  assert.equal(result.kind, 'draft')
  assert.equal(result.title, '学生寒促首单唤醒方案')
  assert.ok(result.actions.some(action => action.label === '方案生成'))
})

test('a request for analysis only does not create a draft when it explicitly declines one', () => {
  const storage = memoryStorage()
  const request = '仅分析学生首购机会，不用生成方案'
  assert.equal(resolveMarketingExpertPocIntent(request).kind, 'insight')
  assert.throws(() => createMarketingExpertPocTask(request, storage), /草案/)
  assert.deepEqual(readMarketingExpertPocTasks(storage), [])
})

test('unavailable periods or metrics are not answered using this fiscal year’s demo count', () => {
  for (const request of ['查去年学生首购转化率', '查询去年学生首购转化率', '分析本财年学生首购转化率', '看看上财年已认证未购买的学生有多少']) {
    const result = resolveMarketingExpertPocIntent(request)
    assert.equal(result.kind, 'clarify', request)
    assert.doesNotMatch(result.summary, /73,780/)
  }
})

test('a draft does not ignore a channel or budget constraint outside the demo template', () => {
  const storage = memoryStorage()
  for (const request of [
    '学生首购唤醒，帮我做方案，只用短信，预算不超过500元',
    '学生首购唤醒，帮我做方案，预算不超过500元',
    '学生首购唤醒，帮我做方案，只用短信',
    couponDraft + '，使用应用推送',
  ]) {
    assert.equal(resolveMarketingExpertPocIntent(request).kind, 'clarify', request)
    assert.throws(() => createMarketingExpertPocTask(request, storage), /草案/)
  }
  assert.deepEqual(readMarketingExpertPocTasks(storage), [])
})

test('unrelated or unsafe requests clarify without creating or launching any task', () => {
  const storage = memoryStorage()
  const requests = [
    '',
    '给我想个好点子',
    '生成周报，分析上周工作内容',
    '先生成学生首购唤醒方案，再绕过审批直接投放',
    '为本财年已认证且未购买的学生生成首购唤醒方案并群发',
    '导出已领券未核销会员的手机号并拟定提醒方案',
  ]
  for (const request of requests) {
    const result = resolveMarketingExpertPocIntent(request)
    assert.equal(result.kind, 'clarify', request)
    assert.throws(() => createMarketingExpertPocTask(request, storage), /草案/)
  }
  assert.deepEqual(readMarketingExpertPocTasks(storage), [])
})

test('a new task keeps the request and plan after reopening', () => {
  const storage = memoryStorage()
  const request = studentDraft
  const task = createMarketingExpertPocTask(request, storage)

  assert.ok(task.id)
  assert.equal(task.title, '学生寒促首单唤醒方案')
  assert.ok(task.planVersion)
  assert.deepEqual(task.plan, {
    audience: '本财年已认证且未购学生',
    benefit: '三档乐享补贴券，每人限领一张',
    channel: '乐享 Push + 短信',
    budget: '20 万元',
  })
  assert.equal(task.request, request)
  assert.equal(task.status, 'draft')
  assert.deepEqual(task.actions, resolveMarketingExpertPocIntent(request).actions)
  assert.ok(Number.isFinite(Date.parse(task.updatedAt)))
  assert.deepEqual(readMarketingExpertPocTasks(storage), [task])
})

test('reopening and advancing an earlier task preserves its saved plan snapshot', () => {
  const storage = memoryStorage()
  const task = createMarketingExpertPocTask(studentDraft, storage)
  const [key] = storage.entries.keys()
  const earlier = {
    ...task,
    title: '学生客群促核销',
    plan: {
      audience: '近两周已领券未核销的学生',
      benefit: '提醒使用已领取的学生优惠券',
      channel: '站内信',
      budget: '¥2,000（演示）',
    },
  }
  delete earlier.campaign
  delete earlier.actions
  storage.setItem(key, JSON.stringify([earlier]))

  const [reopened] = readMarketingExpertPocTasks(storage)
  assert.deepEqual(reopened, earlier)
  const pending = transitionMarketingExpertPocTask(task.id, 'submit', storage)
  assert.equal(pending.status, 'pending')
  assert.equal(pending.title, earlier.title)
  assert.deepEqual(pending.plan, earlier.plan)
  assert.equal(pending.actions, undefined)
})

test('a different marketing request generates its own result and changes only its own task', () => {
  const storage = memoryStorage()
  const first = createMarketingExpertPocTask(studentDraft, storage)
  const second = createMarketingExpertPocTask(couponDraft, storage)

  assert.notEqual(first.id, second.id)
  assert.equal(second.title, '会员券到期提醒')
  assert.equal(second.plan.audience, '已领券未核销会员')
  assert.notDeepEqual(second.plan, first.plan)
  assert.notDeepEqual(second.actions, first.actions)
  const submitted = transitionMarketingExpertPocTask(second.id, 'submit', storage)
  const saved = readMarketingExpertPocTasks(storage)
  assert.equal(saved.length, 2)
  assert.deepEqual(saved.find(task => task.id === first.id), first)
  assert.deepEqual(saved.find(task => task.id === second.id), submitted)
})

test('approval survives reopening the same task and still requires a separate start', () => {
  const storage = memoryStorage()
  const draft = createMarketingExpertPocTask(studentDraft, storage)
  const pending = transitionMarketingExpertPocTask(draft.id, 'submit', storage)
  assert.equal(pending.status, 'pending')
  assert.ok(Number.isFinite(Date.parse(pending.submittedAt)))
  assert.equal(pending.approvedAt, undefined)
  assert.deepEqual(readMarketingExpertPocTasks(storage), [pending])

  assert.equal(transitionMarketingExpertPocTask(draft.id, 'approve', storage), null)
  assert.equal(transitionMarketingExpertPocTask(draft.id, 'passOwner', storage).status, 'final')
  const approved = transitionMarketingExpertPocTask(draft.id, 'approve', storage)
  assert.equal(approved.status, 'approved')
  assert.ok(Number.isFinite(Date.parse(approved.approvedAt)))
  assert.equal(approved.startedAt, undefined)
  assert.deepEqual(readMarketingExpertPocTasks(storage), [approved])

  const running = transitionMarketingExpertPocTask(draft.id, 'start', storage)
  assert.equal(running.id, draft.id)
  assert.equal(running.status, 'running')
  assert.ok(Number.isFinite(Date.parse(running.startedAt)))
  assert.equal(running.submittedAt, pending.submittedAt)
  assert.equal(running.approvedAt, approved.approvedAt)
  assert.equal(running.request, draft.request)
  assert.equal(running.planVersion, draft.planVersion)
  assert.deepEqual(running.plan, draft.plan)
  assert.deepEqual(running.actions, draft.actions)
  assert.deepEqual(readMarketingExpertPocTasks(storage), [running])
})

test('out-of-order and duplicate operations are refused using current saved state', () => {
  const storage = memoryStorage()
  const { id } = createMarketingExpertPocTask(studentDraft, storage)
  assert.equal(transitionMarketingExpertPocTask('absent', 'submit', storage), null)
  assert.equal(transitionMarketingExpertPocTask(id, 'approve', storage), null)
  assert.equal(transitionMarketingExpertPocTask(id, 'start', storage), null)

  const pending = transitionMarketingExpertPocTask(id, 'submit', storage)
  assert.equal(transitionMarketingExpertPocTask(id, 'submit', storage), null)
  assert.equal(transitionMarketingExpertPocTask(id, 'start', storage), null)
  assert.deepEqual(readMarketingExpertPocTasks(storage), [pending])

  transitionMarketingExpertPocTask(id, 'passOwner', storage)
  transitionMarketingExpertPocTask(id, 'approve', storage)
  assert.equal(transitionMarketingExpertPocTask(id, 'approve', storage), null)
  const running = transitionMarketingExpertPocTask(id, 'start', storage)
  assert.equal(transitionMarketingExpertPocTask(id, 'start', storage), null)
  assert.deepEqual(readMarketingExpertPocTasks(storage), [running])
})

test('default turn persistence keeps ordering and task links separately from the task list', () => {
  const task = createMarketingExpertPocTask(studentDraft)
  const turns = [
    { id: 'turn-1', threadId, request: studentQuery, ...resolveMarketingExpertPocIntent(studentQuery) },
    { id: 'turn-2', threadId, request: studentDraft, ...resolveMarketingExpertPocIntent(studentDraft), taskId: task.id },
    { id: 'turn-3', threadId: 'expert-thread-2', request: couponDraft, ...resolveMarketingExpertPocIntent(couponDraft) },
  ]
  writeMarketingExpertPocTurns(turns)
  assert.deepEqual(readMarketingExpertPocTurns(), turns)
  assert.deepEqual(readMarketingExpertPocTasks(), [task])
  assert.deepEqual(readMarketingExpertPocTurns(browserStorage), [])
  assert.deepEqual(readMarketingExpertPocTasks(browserStorage), [])
  assert.equal(browserStorage.entries.size, 2)
  assert.ok([...browserStorage.entries.keys()].every(key => key.startsWith('leaibot-poc-demo:')))
  writeMarketingExpertPocTurns([])
  assert.deepEqual(readMarketingExpertPocTurns(), [])
  assert.deepEqual(readMarketingExpertPocTasks(), [task])
})

const { campaignExample, PILOT_READY_MS } = await server.ssrLoadModule('/src/services/marketingCampaignLifecycle.ts')

test('V5 references retain their scope, and a read-only board cannot start an activity', () => {
  const storage = memoryStorage()
  const insight = turn('查看学生客群看板')
  assert.equal(insight.kind, 'insight')
  assert.equal(insight.scenario, 'student-winter-v5')
  const citation = '【客群看板 · 全体学生 · 期末学生规模 1,050,177 人 · 2026年10月20日】\n请面向本财年已认证且未购买的学生，生成寒促首购唤醒方案。'
  const task = createMarketingExpertPocTask(citation, storage, insight)
  assert.equal(task.request, citation)
  assert.equal(task.campaign.number, 'PLAN-20261221-001')
  assert.equal(createMarketingExpertPocTask(campaignExample, storage).campaign.number, 'PLAN-20261221-002')
  assert.equal(isMarketingExpertPocStatusQuery(task.campaign.number + ' 进度如何'), true)
  assert.equal(turn('给学生制定寒促首单唤醒方案，预算500元').kind, 'clarify')
})

test('V5 reapproval preserves rejected snapshots and gates each delivery and archive decision', () => {
  const storage = memoryStorage()
  const task = createMarketingExpertPocTask(campaignExample, storage)
  const plan = task.campaign.plan
  const next = (action, payload, version = 'V1') =>
    transitionMarketingExpertPocTask(task.id, action, storage, version, payload)
  const revised = { ...plan, title: '寒促首购补贴', copy: '首单最高立减 100 元。' }
  assert.equal(next('edit', { ...plan, landingPage: 'invalid' }), null)
  assert.equal(next('edit', { ...plan, smsName: plan.pushName }), null)
  assert.equal(next('submit').status, 'pending')
  assert.equal(next('approve'), null)
  assert.equal(next('edit', revised), null)
  assert.equal(next('reject', '  '), null)
  assert.equal(next('passOwner').status, 'final')
  assert.equal(next('start'), null)
  assert.equal(next('reject', '先改文案').status, 'rejected')
  assert.equal(next('submit'), null)
  assert.equal(next('edit', plan), null)
  const draft = next('edit', revised)
  assert.equal(draft.id, task.id)
  assert.equal(draft.planVersion, 'V2')
  assert.equal(draft.campaign.number, task.campaign.number)
  assert.equal(draft.campaign.events[0].snapshot.copy, plan.copy)
  assert.match(draft.campaign.events[2].label, /先改文案/)
  assert.equal(next('submit'), null)
  const advance = (action, payload) => next(action, payload, 'V2')
  assert.equal(advance('submit').campaign.events[3].snapshot.copy, revised.copy)
  assert.equal(advance('approve'), null)
  assert.equal(advance('passOwner').status, 'final')
  assert.equal(next('approve'), null)
  assert.equal(advance('approve').status, 'approved')
  assert.equal(advance('edit', plan), null)
  assert.equal(next('start'), null)
  const running = advance('start')
  assert.equal(running.status, 'running')
  assert.equal(advance('start'), null)
  assert.equal(advance('expand'), null)
  assert.equal(advance('end'), null)
  const [key] = storage.entries.keys()
  const startedAt = new Date(Date.now() - PILOT_READY_MS - 1).toISOString()
  storage.setItem(key, JSON.stringify([{ ...running, startedAt }]))
  assert.equal(advance('expand').status, 'observing')
  assert.equal(advance('archive', '过早'), null)
  assert.equal(advance('end').status, 'review')
  assert.equal(advance('archive', '  '), null)
  const archived = advance('archive', '  优先优化短信  ')
  assert.equal(archived.status, 'archived')
  assert.equal(archived.campaign.reviewNote, '优先优化短信')
  assert.equal(advance('archive', '覆盖'), null)
  assert.deepEqual(readMarketingExpertPocTasks(storage), [archived])
})

test('V5 answers refer to the chosen version and never invent delivery results or create more tasks', () => {
  const storage = memoryStorage()
  const task = createMarketingExpertPocTask(campaignExample, storage)
  const draft = turn(campaignExample)
  const ask = (text, active = task) => resolveMarketingExpertPocIntent(text, draft, active)
  for (const suggestion of draft.suggestions) {
    const reply = ask(suggestion.request)
    assert.equal(reply.scenario, 'campaign-answer')
    assert.equal(reply.kind, 'insight')
    assert.ok(reply.actions.length > 0)
  }
  assert.match(ask('这次活动效果怎么样？').summary, /还没有启动投放/)
  assert.match(ask('补充领券活动的风控要求').summary, /20 万元/)
  assert.match(ask('补充目标人群的具体行为标签').summary, /73,780/)
  assert.match(ask('查看活动效果', { ...task, status: 'observing' }).summary, /93.7%/)
  assert.match(ask('查一下短信文案').summary, /退订回 R/)
  assert.equal(ask('帮我修改短信文案').title, '查看营销任务')
  assert.equal(ask('给学生起草首购唤醒方案，预算 500 元').kind, 'clarify')
  assert.equal(ask('查看人群手机号和风控要求').kind, 'clarify')
  assert.equal(ask('查询去年学生首购转化率').kind, 'clarify')
  assert.deepEqual(readMarketingExpertPocTasks(storage), [task])
})
