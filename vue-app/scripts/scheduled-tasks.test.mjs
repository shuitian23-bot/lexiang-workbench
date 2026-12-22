import assert from 'node:assert/strict'
import test, { after, beforeEach } from 'node:test'
import { createServer as createHttpServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { createPinia, setActivePinia } from 'pinia'

const saved = Object.fromEntries(['window', 'document', 'localStorage', 'fetch'].map(key => [key, globalThis[key]]))
const entries = new Map()
let requests, blocked
const storage = {
  getItem: key => entries.get(key) ?? null,
  setItem: (key, value) => {
    if (blocked && key.startsWith('leai_scheduled_tasks')) throw new Error('storage blocked')
    entries.set(key, String(value))
  },
  removeItem: key => entries.delete(key)
}
globalThis.localStorage = storage
globalThis.window = { localStorage: storage, innerWidth: 1280, location: { origin: 'http://schedule.test' } }
globalThis.document = { documentElement: { classList: { add() {}, remove() {} } }, body: { classList: { add() {}, remove() {} } }, querySelector() { return null } }
globalThis.fetch = async () => { requests++; throw new Error('No network access in task demo') }
const host = createHttpServer()
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: { server: host } } })
const { useAIStore } = await server.ssrLoadModule('/src/stores/ai.ts')
const { useAppStore } = await server.ssrLoadModule('/src/stores/app.ts')
const { useScheduledTasksStore } = await server.ssrLoadModule('/src/stores/scheduledTasks.ts')
const { advanceTasks, sampleTasks, taskStatus, readTasks } = await server.ssrLoadModule('/src/services/scheduledTasks.ts')
const { respondToSchedule } = await server.ssrLoadModule('/src/services/scheduleConversation.ts')
const now = Date.parse('2026-12-14T08:00:00+08:00')
const day = 86400000
beforeEach(() => { entries.clear(); requests = 0; blocked = false; setActivePinia(createPinia()) })
after(async () => {
  await server.close(); host.close()
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete globalThis[key]
    else globalThis[key] = value
  }
})

function assertTrial(text) {
  for (const marker of [/试运行/, /数据/, /Skill/i, /确认创建/]) assert.match(text, marker)
}

function createAfterTrial(list, instruction, at = now) {
  const before = JSON.stringify(list)
  const trial = respondToSchedule(list, instruction, at)
  assertTrial(trial.text)
  assert.ok(trial.setup && !trial.changed && !trial.createdId)
  assert.equal(JSON.stringify(list), before)
  return respondToSchedule(list, '确认创建', at, undefined, trial.setup)
}

test('one-time and repeating runs refresh the effective period, survive reload and stop after cancellation', () => {
  const list = sampleTasks(now)
  const order = list[0]
  const previous = order.runs[0].output
  assert.equal(advanceTasks(list, now + day), true)
  assert.notEqual(order.runs[0].output, previous)
  assert.equal(advanceTasks(list, now + day), false)
  const pending = respondToSchedule(list, '请把每天九点的订单日报取消', now + day).pending
  assert.equal(pending.id, order.id)
  assert.ok(order.nextAt)
  const count = order.runs.length
  respondToSchedule(list, '确认取消', now + day + 100, pending)
  assert.equal(taskStatus(order), '已取消')
  assert.equal(order.nextAt, null)
  assert.ok(createAfterTrial(list, '1分钟后提醒我检查回款', now + day).changed)
  assert.equal(list[0].runs.length, 0)
  const loaded = readTasks(JSON.stringify(list), now + day)
  advanceTasks(loaded, now + 90 * day)
  assert.equal(loaded[0].runs.length, 1)
  assert.equal(taskStatus(loaded[0]), '已完成')
  assert.equal(loaded[1].runs.length, count)
  assert.equal(loaded[2].runs.length, 20)
  assert.ok(loaded[2].nextAt > now + 90 * day)
  assert.equal(advanceTasks(loaded, now + 90 * day), false)
})

test('only one identified active schedule can be confirmed and ambiguous requests are read-only', () => {
  const list = sampleTasks(now)
  const say = (text, pending) => respondToSchedule(list, text, now, pending)
  assert.ok(createAfterTrial(list, '每周一上午9点生成销售周报').changed)
  assert.match(createAfterTrial(list, '每周一上午9点生成销售周报').text, /没有重复/)
  assert.ok(createAfterTrial(list, '每周二上午九点生成销售周报').changed)
  assert.equal(list.length, 6)
  assert.match(say('取消销售周报').text, /请指定/)
  for (const q of ['取消T001 T002', '取消全部定时任务', '不要把T001取消', '取消定时任务 T999']) {
    assert.ok(!say(q)?.pending, q)
  }
  const pending = say('我想取消定时任务 T005').pending
  assert.equal(pending.id, 'T005')
  assert.ok(!say('好的', pending).changed)
  assert.ok(!respondToSchedule(list, '确认取消', now + 301000, pending).changed)
  assert.ok(say('确认取消', pending).changed)
  assert.ok(!say('确认取消', pending).changed)
  assert.equal(list.filter(t => t.cancelledAt).length, 1)
  assert.equal(taskStatus(list[0]), '进行中')
})

test('time filters, product actions, negation and questions do not create personal schedules', () => {
  const list = sampleTasks(now)
  const before = JSON.stringify(list)
  for (const q of ['取消订单', '统计每天的订单总数', '查询今天上午9点的订单总数', '今天9点前的订单查询', '分析每周一上午9点的订单量', '明天上午9点上架商品', '查询 GEO 统计数据']) {
    assert.equal(respondToSchedule(list, q, now), null, q)
  }
  for (const q of ['我不想每天9点生成订单日报', '每天9点不要生成订单日报', '每天上午9点生成日报的定时任务能取消吗', '这个任务每天9点还在运行吗', '每天25点生成月报', '每天生成销售日报', '怎么创建定时任务']) {
    const response = respondToSchedule(list, q, now)
    assert.ok(!response?.pending && !response?.changed, q)
  }
  for (const q of ['我有哪些定时任务？', '查看我的定时任务', '我的定时任务', '打开我的定时任务']) assert.ok(respondToSchedule(list, q, now).openList)
  assert.equal(JSON.stringify(list), before)
})

test('the assistant keeps consent, account ownership and live cancellation context separate', async () => {
  const app = useAppStore()
  app.user = 'schedule-a'
  const ai = useAIStore()
  const tasks = useScheduledTasksStore()
  const routes = []
  const send = async text => {
    ai.inputText = text
    await ai.send('portal.home', { appStore: app, router: { push: path => routes.push(path) } })
  }
  await send('每天上午9点生成门店销售日报')
  assert.equal(ai.usageNoticeOpen, true)
  assert.equal(tasks.tasks.length, 0)
  await ai.acceptUsageNotice()
  assertTrial(ai.messages.at(-1).text)
  assert.equal(tasks.tasks.length, 4)
  await send('确认执行结果')
  assert.equal(tasks.tasks[0].title, '门店销售日报')
  assert.deepEqual(tasks.tasks[0].runs, [])
  const action = ai.messages.at(-1).actionItems.find(item => item.label === '查看我的定时任务')
  await ai.runTaskAction(action, 'portal.home', { appStore: app, router: { push: path => routes.push(path) } })
  assert.equal(ai.messages.at(-1).scheduleList, true)
  for (const query of ['查看我的定时任务', '打开我的定时任务']) {
    await send(query)
    assert.equal(ai.messages.at(-1).scheduleList, true)
    assert.deepEqual(routes, [])
  }
  await send('查询 T001 的执行结果')
  assert.ok(ai.messages.at(-1).text.includes(tasks.tasks.find(task => task.id === 'T001').runs[0].output))
  assert.deepEqual(routes, [])
  await send('打开我的定时任务页面')
  assert.deepEqual(routes, ['/agent/scheduled-tasks'])
  await send('取消门店销售日报')
  assert.match(ai.messages.at(-1).text, /确认取消/)
  ai.newConversation()
  await send('确认取消')
  assert.ok(tasks.tasks[0].nextAt)
  await send('取消门店销售日报')
  await send('保留')
  await send('确认取消')
  assert.ok(tasks.tasks[0].nextAt)
  await send('取消门店销售日报')
  app.user = 'schedule-b'
  tasks.refresh()
  assert.ok(!JSON.stringify(ai.loadConversations()).includes('门店销售日报'))
  assert.ok(!JSON.stringify(tasks.tasks).includes('门店销售日报'))
  assert.ok(!ai.messages.length)
  app.user = 'schedule-a'
  await send('确认取消')
  assert.ok(tasks.tasks[0].nextAt)
  await send('取消门店销售日报')
  await send('确认取消')
  tasks.refresh()
  assert.equal(taskStatus(tasks.tasks[0]), '已取消')
  assert.equal(requests, 0)
})

test('failed storage writes do not report creation or cancellation', () => {
  useAppStore().user = 'schedule-a'
  const tasks = useScheduledTasksStore()
  tasks.refresh()
  blocked = true
  assertTrial(tasks.respond('每天9点生成门店日报').text)
  assert.match(tasks.respond('确认创建').text, /存储/)
  assert.equal(tasks.tasks.length, 4)
  tasks.respond('取消T001')
  assert.match(tasks.respond('确认取消').text, /存储/)
  assert.equal(taskStatus(tasks.tasks[0]), '进行中')
  blocked = false
  tasks.refresh()
  assert.equal(tasks.error, '')
  assert.equal(taskStatus(tasks.tasks[0]), '进行中')
})

test('only the immediately preceding creation resolves an implicit cancellation target', () => {
  useAppStore().user = 'schedule-a'
  const tasks = useScheduledTasksStore()
  assertTrial(tasks.respond('每周一上午9点生成销售周报').text)
  assert.ok(tasks.respond('确认创建').changed)
  tasks.refresh()
  assert.equal(tasks.respond('取消刚才创建的定时任务').pending.id, 'T005')
  tasks.respond('保留')
  assert.ok(!tasks.respond('取消这个定时任务').pending)
  assert.ok(!tasks.respond('确认取消').changed)
  assertTrial(tasks.respond('每周二下午3点生成渠道周报').text)
  assert.equal(tasks.respond('确认执行结果').createdId, 'T006')
  const stop = tasks.respond('停用这个定时任务')
  assert.equal(stop.pending.id, 'T006')
  assert.match(stop.text, /确认停用/)
  assert.ok(tasks.respond('确认停用').changed)
  assert.equal(taskStatus(tasks.tasks[0]), '已取消')
  assert.equal(taskStatus(tasks.tasks[1]), '进行中')
})

test('the assistant guides setup and saves only the reviewed plan, not a partial response', async () => {
  const app = useAppStore()
  app.user = 'schedule-setup'
  const tasks = useScheduledTasksStore()
  const ai = useAIStore()
  ai.inputText = '汇总昨日订单并生成日报'
  ai.sendShortcut('我的定时任务', 'portal.home')
  assert.equal(ai.usageNoticeOpen, true)
  assert.equal(ai.messages.length, 0)
  await ai.acceptUsageNotice()
  assert.equal(ai.messages.at(-1).scheduleList, true)
  assert.ok(!tasks.setup)
  assert.equal(ai.inputText, '汇总昨日订单并生成日报')
  ai.startScheduleSetup()
  assert.equal(ai.open, true)
  assert.match(ai.messages.at(-1).text, /定时做什么/)
  assert.equal(ai.inputText, '汇总昨日订单并生成日报')
  assert.equal(ai.usageNoticeOpen, false)
  await ai.send('portal.home')
  assert.equal(ai.usageNoticeOpen, false)
  assert.match(ai.messages.at(-1).text, /什么时候执行/)
  const send = async text => {
    ai.inputText = text
    await ai.send('portal.home')
    return ai.messages.at(-1).text
  }
  const original = await send('每天上午九点')
  assertTrial(original)
  assert.match(original, /每天 09:00/)
  tasks.refresh()
  const preview = await send('改成每周五下午3点')
  assert.match(preview, /每周五 15:00/)
  assertTrial(preview)
  assert.equal(tasks.tasks.length, 4)
  assert.match(await send('确认创建'), /已创建演示任务/)
  tasks.refresh()
  assert.equal(tasks.tasks[0].instruction, '汇总昨日订单并生成日报')
  assert.deepEqual(tasks.tasks[0].runs, [])
  assert.deepEqual(tasks.tasks[0].rule, { kind: 'weekly', weekday: 5, hour: 15, minute: 0 })
  assert.match(await send('确认创建'), /没有待确认/)
  assert.equal(tasks.tasks.length, 5)
  assert.equal(requests, 0)
})

test('time-first setup, partial schedules, corrections and explicit abandon', () => {
  const app = useAppStore()
  app.user = 'partial'
  const tasks = useScheduledTasksStore()
  const say = text => tasks.respond(text).text
  assert.match(say('帮我配置一下定时任务吧'), /定时做什么/)
  assert.match(say('每周一'), /几点/)
  assert.match(say('上午九点'), /定时做什么/)
  assert.match(say('生成每日销售报告'), /每周一 09:00/)
  const revised = say('内容改为汇总昨日线索')
  assertTrial(revised)
  assert.match(revised, /汇总昨日线索/)
  assert.match(say('改成10点半'), /每周一 10:30/)
  assert.match(say('放弃配置'), /没有创建/)
  assert.match(say('确认创建'), /没有待确认/)
  assert.match(say('配置定时任务'), /定时做什么/)
  assert.match(say('下午2点'), /哪天/)
  assert.match(say('每个工作日'), /工作日 14:00/)
  assert.match(say('统计每天的订单'), /确认创建/)
  assert.match(say('改成每天25点'), /有效/)
  assert.doesNotMatch(say('确认创建'), /已创建/)
  assert.match(say('每天9点'), /每天 09:00/)
  assert.match(say('配置定时任务，明天9点生成报告'), /09:00/)
  assert.match(say('改成10点'), /10:00/)
  assert.match(say('新建定时任务，生成周报'), /什么时候/)
  assert.equal(tasks.tasks.length, 4)
})

test('unconfirmed setup cannot survive a new conversation, a different user or a stale time', () => {
  const app = useAppStore()
  app.user = 'owner'
  const tasks = useScheduledTasksStore()
  const ai = useAIStore()
  const setup = '配置一个定时任务，每天9点生成订单日报'
  for (const reset of [() => ai.newConversation(), () => { app.user = 'other' }]) {
    assert.match(tasks.respond(setup).text, /确认创建/)
    reset()
    assert.ok(!tasks.respond('确认创建').changed)
    assert.equal(tasks.tasks.length, 4)
  }
  const list = sampleTasks(now)
  const preview = respondToSchedule(list, '配置定时任务，1分钟后提醒我开会', now)
  assert.match(respondToSchedule(list, '确认创建', now + 61000, undefined, preview.setup).text, /时间已过/)
  assert.match(respondToSchedule(list, '确认创建', now + 1200000, undefined, preview.setup).text, /重新开始/)
  assert.equal(list.length, 4)
})

test('incomplete requests cannot create placeholder tasks or consume unrelated approvals', () => {
  const list = sampleTasks(now)
  const say = (text, draft) => respondToSchedule(list, text, now, undefined, draft)
  for (const q of ['确认保存', '确认配置', '确认审批', '查一下定时任务配置页面以外的数据吗']) {
    assert.ok(!say(q)?.setup)
  }
  const time = say('每天9点提醒我')
  assert.match(time.text, /定时做什么/)
  assert.ok(!say('确认创建', time.setup).changed)
  const partial = say('每天生成门店销售日报')
  assert.match(say('上午九点', partial.setup).text, /门店销售日报/)
  const open = say('帮我设置一个定时任务')
  assert.ok(say('我的定时任务', open.setup).openList)
  assert.ok(say('取消 T001', open.setup).pending)
  assert.equal(say('打开销售看板', open.setup), null)
  assert.equal(list.length, 4)
})

test('the assistant reads stored results by task ID or name, keeping ordinary queries and the list distinct', () => {
  const list = sampleTasks(now)
  advanceTasks(list, now + 5 * day)
  const before = JSON.stringify(list)
  const say = text => respondToSchedule(list, text, now + 5 * day)
  const history = list[0].runs
  for (const q of ['查询 T001 的执行结果', '订单日报上次的结果', '查看定时任务 T001 的结果', '订单日报最近一次的执行结果是什么？']) {
    const answer = say(q)
    assert.ok(answer.text.includes(history[0].output), q)
    assert.ok(!answer.text.includes(history[1].output), q)
    assert.match(answer.text, /模拟/)
    assert.ok(!answer.changed && !answer.openList && !answer.pending)
  }
  assert.ok(say('查看定时任务 T002 的结果').text.includes(list[1].runs[0].output))
  for (const q of ['T001 最近3次执行记录', '查询订单日报最近三次的结果']) {
    const text = say(q).text
    assert.ok(history.slice(0, 3).every(run => text.includes(run.output)))
    assert.ok(!text.includes(history[3].output))
  }
  assert.ok(history.every(run => say('查看订单日报历史执行记录').text.includes(run.output)))
  assert.match(say('T004 的执行结果').text, /已完成/)
  assert.match(say('查询 T999 的执行结果').text, /没有找到/)
  assert.match(say('查询 T001 和 T002 的执行结果').text, /一次查询一项/)
  for (const q of ['查看我的定时任务', '打开我的定时任务', '打开我的定时任务页面']) assert.ok(say(q).openList)
  for (const q of ['查询订单结果', '查询今日销售记录', '打开审批记录', '查看销售商品 T001 的审核结果', '停用商品 T001']) assert.equal(say(q), null)
  assert.equal(JSON.stringify(list), before)
})

test('result requests distinguish ambiguous names, no runs yet and retained runs after a confirmed stop', () => {
  const list = sampleTasks(now)
  const say = (text, pending) => respondToSchedule(list, text, now, pending)
  const previous = list[0].runs[0].output
  assert.equal(createAfterTrial(list, '每周一上午九点生成订单日报').createdId, 'T005')
  assert.match(say('查询订单日报的执行结果').text, /按编号查询/)
  assert.match(say('查询 T005 的执行结果').text, /尚无执行记录.*下次执行/)
  assert.ok(!say('把订单日报停用').pending)
  const stop = say('停用 T001')
  assert.match(stop.text, /确认停用/)
  assert.equal(stop.pending.id, 'T001')
  assert.match(say('好的', stop.pending).text, /确认停用/)
  assert.ok(!respondToSchedule(list, '确认停用', now + 300000, stop.pending).changed)
  assert.ok(!say('确认停用').changed)
  assert.ok(!say('不要停用', stop.pending).pending)
  assert.ok(say('确认停用', stop.pending).changed)
  assert.ok(!say('确认停用', stop.pending).changed)
  advanceTasks(list, now + day)
  const saved = say('查询 T001 最近的执行结果').text
  assert.match(saved, /已取消/)
  assert.ok(saved.includes(previous))
  assert.match(say('停用 T001').text, /无需停用/)
})

test('only a single active target can be stopped, with cancellation wording still accepted', () => {
  useAppStore().user = 'stop'
  const tasks = useScheduledTasksStore()
  const say = text => tasks.respond(text)
  for (const q of ['停用所有定时任务', '停用 T001 T002', '怎么停用 T001？', '停用 T004', '不停用订单日报', '别把 T001 停用']) {
    assert.ok(!say(q)?.pending, q)
    assert.ok(!say('确认停用').changed)
  }
  assert.equal(say('把订单日报停用').pending.id, 'T001')
  assert.match(say('保留').text, /保留/)
  assert.ok(!say('确认停用').changed)
  assert.equal(say('停用订单日报').pending.id, 'T001')
  assert.match(say('查询 T001 的结果').text, /进行中/)
  assert.ok(!say('确认停用').changed)
  assert.equal(say('停用订单日报').pending.id, 'T001')
  assert.ok(say('确认取消').changed)
  tasks.refresh()
  assert.equal(taskStatus(tasks.tasks[0]), '已取消')
  assert.equal(requests, 0)
})

test('trial and revision do not write schedules, draft results are never recorded as actual runs', () => {
  useAppStore().user = 'schedule-trial'
  const tasks = useScheduledTasksStore()
  tasks.refresh()
  const before = new Map(entries)
  const first = tasks.respond('每天上午9点生成渠道销售日报')
  assertTrial(first.text)
  assert.match(first.text, /渠道销售日报/)
  assert.deepEqual(entries, before)
  const next = tasks.respond('任务内容改为汇总新增线索')
  assertTrial(next.text)
  assert.match(next.text, /汇总新增线索/)
  assert.deepEqual(entries, before)
  assert.ok(!tasks.respond('放弃配置').changed)
  assert.ok(!tasks.respond('确认创建').changed)
  assert.deepEqual(entries, before)
  assertTrial(tasks.respond('每天上午9点生成渠道销售日报').text)
  assert.ok(tasks.respond('确认执行结果').changed)
  tasks.refresh()
  assert.equal(tasks.tasks.length, 5)
  assert.deepEqual(tasks.tasks[0].runs, [])
  assert.match(tasks.respond('T005 的执行结果').text, /尚无执行记录/)
  assert.equal(requests, 0)
})

test('trial confirmation binds the displayed data window and Skills, and refreshes across Beijing midnight', () => {
  const midnight = Date.parse('2026-12-23T00:00:00+08:00')
  const tasks = sampleTasks(midnight - 1000)
  const review = respondToSchedule(tasks, '每天9点汇总昨日订单和线索', midnight - 1000)
  assert.match(review.text, /本次执行数据范围/)
  assert.match(review.text, /本次执行调用的 Skill/)
  assert.match(review.text, /成交单量、成交金额/)
  assert.match(review.text, /新增量、待跟进量/)
  assert.equal(review.setup.trial.dates, '2026-12-21')
  assert.deepEqual(review.setup.trial.skills, ['订单报表数据查询及导出（仅查询）', '线索看板查询'])
  const refreshed = respondToSchedule(tasks, '确认创建', midnight, undefined, review.setup)
  assertTrial(refreshed.text)
  assert.equal(refreshed.setup.trial.dates, '2026-12-22')
  assert.equal(tasks.length, 4)
  const saved = respondToSchedule(tasks, '确认执行结果', midnight, undefined, refreshed.setup)
  assert.equal(saved.createdId, 'T005')
  const restored = readTasks(JSON.stringify(tasks), midnight)
  assert.deepEqual(restored[0].approvedTrial, refreshed.setup.trial)
  assert.match(respondToSchedule(restored, '查看 T005 的试运行结果', midnight).text, /2026-12-22/)
  assert.deepEqual(restored[0].runs, [])
  advanceTasks(restored, midnight + 9 * 3600000)
  assert.equal(restored[0].runs[0].output, refreshed.setup.trial.output)
  advanceTasks(restored, midnight + 33 * 3600000)
  assert.match(restored[0].runs[0].output, /2026-12-23/)
})

test('only the current trial button can save, and reminder previews do not request business data', async () => {
  useAppStore().user = 'trial-buttons'
  const ai = useAIStore()
  const tasks = useScheduledTasksStore()
  ai.inputText = '每周一上午九点生成销售周报'
  await ai.send('portal.home')
  await ai.acceptUsageNotice()
  const old = ai.messages.at(-1)
  assert.ok(old.scheduleTrial)
  ai.inputText = '内容改为提醒我跟进订单'
  await ai.send('portal.home')
  const updated = ai.messages.at(-1)
  assert.match(updated.text, /不读取业务数据/)
  assert.doesNotMatch(updated.text, /订单报表数据查询/)
  ai.confirmScheduleTrial(old.id)
  assert.equal(tasks.tasks.length, 4)
  ai.confirmScheduleTrial(updated.id)
  ai.confirmScheduleTrial(updated.id)
  assert.equal(tasks.tasks.length, 5)
  assert.deepEqual(tasks.tasks[0].approvedTrial.skills, ['工作台提醒预览'])
  assert.equal(requests, 0)
})

test('the original inventory request asks only for a time, then previews stock before any save', async () => {
  useAppStore().user = 'stock-owner'
  const ai = useAIStore()
  const tasks = useScheduledTasksStore()
  const send = async text => {
    ai.inputText = text
    await ai.send('portal.home')
    if (ai.usageNoticeOpen) await ai.acceptUsageNotice()
    const reply = ai.messages.at(-1)
    assert.equal(reply.role, 'assistant')
    assert.ok(!reply.task && !reply.authRequest)
    assert.doesNotMatch(reply.text, /首页指标查询/)
    return reply.text
  }
  const prompt = await send('你每天给我发一下库存情况')
  assert.match(prompt, /每天.*几点/)
  assert.match(prompt, /库存情况/)
  assert.equal(tasks.setup.frequency, '每天')
  assert.equal(tasks.tasks.length, 4)
  const result = await send('上午9点')
  assertTrial(result)
  assert.match(result, /每天 09:00/)
  assert.match(result, /可售.*件.*低库存.*缺货/)
  assert.match(result, /商品库存查询/)
  assert.doesNotMatch(result, /订单报表|任务文本预览/)
  assert.equal(tasks.tasks.length, 4)
  assert.match(await send('确认创建'), /已创建/)
  const task = tasks.tasks[0]
  assert.equal(task.title, '库存情况')
  assert.equal(task.rule.kind, 'daily')
  assert.equal(task.rule.hour, 9)
  assert.deepEqual(task.runs, [])
  advanceTasks([task], task.nextAt)
  assert.match(task.runs[0].output, /可售.*件.*缺货/)
  assert.match(await send('停用库存情况'), /确认停用/)
  assert.match(await send('确认停用'), /已停用/)
  assert.equal(requests, 0)
})

test('colloquial recurring delivery handles timing and word order without hijacking stock lookups', () => {
  const tasks = sampleTasks(now)
  const say = (text, draft) => respondToSchedule(tasks, text, now, undefined, draft)
  for (const input of ['每天发我一下库存情况', '麻烦你每天把库存情况发给我', '以后每天推送库存情况', '能不能每天给我发一份库存情况？', '每天给我发一下库存情况吧']) {
    const first = say(input)
    assert.match(first?.text || '', /每天.*几点/, input)
    assert.match(say('9点', first.setup).text, /商品库存查询/, input)
  }
  assert.match(say('你每天上午九点给我发一下库存情况').text, /每天 09:00/)
  assert.match(say('每周一把订单日报发给我').text, /每周一.*几点/)
  assert.match(say('每个工作日给我发一下线索情况').text, /工作日.*几点/)
  assert.match(say('周三下午两点', say('每周给我发一下库存情况').setup).text, /每周三 14:00/)
  assert.match(say('3号上午八点', say('每月给我发一份库存概况').setup).text, /每月3日 08:00/)
  for (const input of ['你给我发一下库存情况', '帮我查一下每天的库存情况', '你每天发货多少件？', '请分析每天上午9点的库存', '每天的库存情况怎么样', '每天发货', '请不要每天给我发一下库存情况', '你每天都给我发了哪些报表？']) {
    const reply = say(input)
    assert.ok(!reply?.setup && !reply?.changed, input)
  }
  assert.equal(tasks.length, 4)
})

test('schedule queries route through the assistant without authorization, network requests or task changes', async t => {
  const { cases } = await import('./schedule-query-cases.mjs')
  for (const { query, kind } of cases) {
    if (kind === 'ordinary' || kind === 'deny') continue
    await t.test(kind + ' · ' + query, async () => {
      useAppStore().user = 'schedule-routing'
      const ai = useAIStore()
      const tasks = useScheduledTasksStore()
      tasks.refresh()
      const before = JSON.stringify(tasks.tasks)
      ai.newConversation()
      ai.inputText = query
      await ai.send('portal.home')
      if (ai.usageNoticeOpen) await ai.acceptUsageNotice()
      const reply = ai.messages.at(-1)
      assert.equal(reply.role, 'assistant')
      assert.equal(reply.scheduleOwner, tasks.scope)
      assert.ok(!reply.task && !reply.authRequest)
      assert.equal(requests, 0)
      assert.equal(JSON.stringify(tasks.tasks), before)
      assert.equal(Boolean(reply.scheduleTrial), kind === 'trial')
      assert.equal(Boolean(reply.scheduleList), kind === 'list')
      if (kind === 'trial') {
        assertTrial(reply.text)
        const { data, output, skills } = tasks.setup.trial
        for (const value of ['数据范围', data, output, ...skills]) assert.ok(reply.text.includes(value), value)
      } else assert.ok(!tasks.setup?.trial)
      if (kind === 'stop') assert.match(reply.text, /确认(?:停用|取消)/)
    })
  }
})

function conversationFixture() {
  const app = useAppStore()
  app.user = 'schedule-switch'
  const ai = useAIStore()
  ai.toggleOpen(true)
  ai.acceptUsageNotice()
  const schedules = useScheduledTasksStore()
  schedules.refresh()
  const say = (text, page = 'portal.home') => {
    ai.inputText = text
    return ai.send(page)
  }
  return { app, ai, schedules, say }
}

test('opening Query evidence or restoring history drops a previous cancellation request', async () => {
  const { ai, schedules, say } = conversationFixture()
  await say('取消 T001')
  const previous = ai.localConvId
  ai.showQueryEvidence({ title: '购买意向', dateRange: '12月', mode: '统计', rows: [{ query: '采购', count: 2 }] })
  await say('确认取消')
  assert.equal(taskStatus(schedules.tasks[0]), '进行中')
  ai.newConversation()
  await say('取消 T002')
  ai.restoreConversation(previous)
  await say('确认取消')
  assert.equal(taskStatus(schedules.tasks[1]), '进行中')
  assert.match(ai.messages.at(-1).text, /没有可确认/)
  assert.equal(requests, 0)
})

test('a queued schedule cannot execute in a restored conversation or append a stopped reply there', async () => {
  const { ai, schedules, say } = conversationFixture()
  await say('取消 T001')
  const previous = ai.localConvId
  ai.newConversation()
  const running = say('QA original request')
  assert.ok(ai.loading)
  await say('每周二10点生成门店周报')
  assert.equal(ai.queuedMessages.length, 1)
  ai.restoreConversation(previous)
  await running
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(ai.localConvId, previous)
  assert.equal(ai.queuedMessages.length, 0)
  assert.equal(ai.loading, false)
  assert.equal(schedules.tasks.length, 4)
  assert.match(ai.messages.at(-1).text, /请回复“确认取消”/)
  assert.equal(requests, 0)
})

test('stopping a reply continues the queue but a new conversation invalidates a dequeued schedule', async () => {
  const { ai, schedules, say } = conversationFixture()
  const running = say('QA original request')
  await say('每周二10点生成门店周报')
  ai.stopCurrentResponse()
  await running
  ai.newConversation()
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(schedules.tasks.length, 4)
  assert.equal(ai.messages.length, 0)
  assert.equal(requests, 0)
})

test('interrupting in the same chat drains commands without pre-confirming creation or cancellation', async () => {
  const { ai, schedules, say } = conversationFixture()
  const running = say('QA original request')
  await say('每周二10点生成门店周报')
  await say('取消 T001')
  await say('确认取消')
  ai.stopCurrentResponse()
  await running
  for (let i = 0; i < 50 && ai.messages.length < 8; i++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(ai.queuedMessages.length, 0)
  const trial = ai.messages.find(message => message.scheduleTrial)
  assertTrial(trial.text)
  assert.match(trial.text, /门店周报/)
  assert.equal(schedules.tasks.length, 4)
  assert.equal(taskStatus(schedules.tasks.find(task => task.id === 'T001')), '进行中')
  assert.match(ai.messages.at(-1).text, /没有可确认/)
  assert.equal(requests, 0)
})

test('negative business commands and order numbers are not scheduling commands', () => {
  const list = sampleTasks(now)
  assert.match(respondToSchedule(list, '别把 T001 停用', now).text, /没有更改/)
  for (const text of ['不要取消订单', '取消订单 T001', '取消采购申请 T002', '不要停止营销活动', '不要把订单 T001 取消']) {
    assert.equal(respondToSchedule(list, text, now), null, text)
  }
})
