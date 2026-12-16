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
  respondToSchedule(list, '1分钟后提醒我检查回款', now + day)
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
  assert.ok(say('每周一上午9点生成销售周报').changed)
  assert.match(say('每周一上午9点生成销售周报').text, /没有重复/)
  say('每周二上午九点生成销售周报')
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
  assert.equal(tasks.tasks[0].title, '门店销售日报')
  await send('查看我的定时任务')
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
  assert.match(tasks.respond('每天9点生成门店日报').text, /存储/)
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
  tasks.respond('每周一上午9点生成销售周报')
  tasks.refresh()
  assert.equal(tasks.respond('取消刚才创建的定时任务').pending.id, 'T005')
  tasks.respond('保留')
  assert.ok(!tasks.respond('取消这个定时任务').pending)
  assert.ok(!tasks.respond('确认取消').changed)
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

test('interrupting in the same chat drains local commands in order without pre-confirming a cancellation', async () => {
  const { ai, schedules, say } = conversationFixture()
  const running = say('QA original request')
  await say('每周二10点生成门店周报')
  await say('取消 T001')
  await say('确认取消')
  ai.stopCurrentResponse()
  await running
  for (let i = 0; i < 50 && ai.messages.length < 8; i++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(ai.queuedMessages.length, 0)
  assert.equal(schedules.tasks.length, 5)
  assert.equal(taskStatus(schedules.tasks.find(task => task.id === 'T001')), '进行中')
  assert.match(ai.messages.at(-1).text, /没有可确认/)
  assert.equal(requests, 0)
})

test('negative business commands and order numbers are not scheduling commands', () => {
  const list = sampleTasks(now)
  for (const text of ['不要取消订单', '取消订单 T001', '取消采购申请 T002', '不要停止营销活动']) {
    assert.equal(respondToSchedule(list, text, now), null, text)
  }
})
