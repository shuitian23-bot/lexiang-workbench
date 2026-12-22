import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { cases } from './schedule-query-cases.mjs'

const server = await createServer({ logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false } })
const { respondToSchedule } = await server.ssrLoadModule('/src/services/scheduleConversation.ts')
const { sampleTasks } = await server.ssrLoadModule('/src/services/scheduledTasks.ts')
const { describeSchedule } = await server.ssrLoadModule('/src/services/scheduleClock.ts')
const now = Date.parse('2026-12-22T15:30:00+08:00')
const results = []
after(async () => {
  await server.close()
  if (process.env.SCHEDULE_RESULTS_FILE) writeFileSync(process.env.SCHEDULE_RESULTS_FILE, JSON.stringify(results, null, 2))
})

assert.equal(new Set(cases.map(item => item.query)).size, cases.length)
for (const item of cases) {
  const { kind, group, query, topic, time, follow, reply } = item
  test(group + ' · ' + query, () => {
    const list = sampleTasks(now)
    const snapshot = JSON.stringify(list)
    const first = respondToSchedule(list, query, now)
    const next = follow ? respondToSchedule(list, follow, now, undefined, first?.setup) : first
    if (kind === 'ordinary') assert.equal(first, null)
    else if (kind === 'deny') assert.ok(!first?.setup && !first?.pending && !first?.changed)
    else if (kind === 'list') assert.ok(first?.openList)
    else if (kind === 'result') assert.match(first?.text || '', /执行(记录|结果)（北京时间/)
    else if (kind === 'stop') assert.equal(first?.pending?.id, 'T001')
    else {
      assert.ok(first?.setup && !first.pending && !first.openList, first?.text || 'missed setup')
      if (topic) assert.ok(first.setup.instruction?.includes(topic), JSON.stringify(first.setup))
      if (kind !== 'trial') assert.ok(!first.setup.trial && !first.setup.reviewAt)
      if (kind === 'ask') assert.ok(first.text.includes(reply), first.text)
      if (kind === 'adjust') {
        assert.match(first.text, /支持|指定|有效|一次|调整/)
        assert.ok(!respondToSchedule(list, '确认创建', now, undefined, first.setup)?.changed)
      }
      if (time) {
        assert.ok(next?.setup?.trial && next.setup.reviewAt > now, next?.text || 'missing trial')
        assert.ok(next.setup.instruction.includes(topic), next.setup.instruction)
        if (time === '单次') assert.equal(next.setup.rule.kind, 'once')
        else assert.equal(describeSchedule(next.setup.rule), time)
        assert.match(next.text, /试运行结果[\s\S]+本次执行数据范围[\s\S]+本次执行调用的 Skill[\s\S]+确认创建/)
        const skill = /提醒/.test(query) ? '工作台提醒预览' : /库存|缺货/.test(topic) ? '商品库存查询'
          : /销售|订单/.test(topic) ? '订单报表数据查询' : /线索/.test(topic) ? '线索看板查询' : '任务文本预览'
        assert.ok(next.setup.trial.skills.some(value => value.includes(skill)), next.text)
      }
    }
    assert.equal(JSON.stringify(list), snapshot)
    results.push({ ...item, first: first?.text || '', after: follow ? next?.text : '', plan: next?.setup?.rule && describeSchedule(next.setup.rule), skills: next?.setup?.trial?.skills })
  })
}

test('changes invalidate the old trial and a declined or unclear edit cannot be confirmed', () => {
  const tasks = sampleTasks(now)
  const ask = (query, draft) => respondToSchedule(tasks, query, now, undefined, draft)
  const before = ask('每天9点推送库存').setup
  for (const edit of ['暂时不创建', '只看华北区', '每隔两天推送库存', '改成每天25点', '改成每天9点和下午3点推送库存']) {
    const changed = ask(edit, before)
    assert.ok(!changed?.setup?.trial, edit)
    assert.ok(!ask('确认创建', changed?.setup)?.changed, edit)
  }
  const edited = ask('改成每天下午3点发给我', before).setup
  assert.equal(edited.instruction, '推送库存')
  assert.equal(describeSchedule(edited.rule), '每天 15:00')
  assert.deepEqual(edited.trial.skills, before.trial.skills)
  const after = ask('换到下午五点', before).setup
  assert.equal(describeSchedule(after.rule), '每天 17:00')
  assert.equal(after.instruction, '推送库存')
  assert.ok(after.trial)
  assert.equal(tasks.length, 4)
  assert.equal(ask('确认创建', after).createdId, 'T005')
  assert.deepEqual(tasks[0].approvedTrial, after.trial)
})

test('weekday, time, and task content can be supplied in separate turns', () => {
  for (const [input, a, b, scheduled] of [
    ['每周汇总订单', '下午三点', '星期三', '每周三 15:00'],
    ['每周汇总订单', '周三', '下午三点', '每周三 15:00'],
    ['每月汇总订单', '二号', '中午12点', '每月2日 12:00'],
    ['配置一个定时任务', '汇总订单', '每天9点', '每天 09:00']
  ]) {
    const tasks = sampleTasks(now)
    const ask = (text, draft) => respondToSchedule(tasks, text, now, undefined, draft).setup
    const partial = ask(a, ask(input))
    assert.ok(!partial.trial && !partial.reviewAt)
    const ready = ask(b, partial)
    assert.equal(ready.instruction, '汇总订单')
    assert.equal(describeSchedule(ready.rule), scheduled)
    assert.ok(ready.trial && tasks.length === 4)
  }
})
