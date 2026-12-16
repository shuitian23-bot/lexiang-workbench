import assert from 'node:assert/strict'
import test from 'node:test'
import { describeSchedule, formatScheduleTime, nextOccurrence, parseSchedule } from '../src/services/scheduleClock.ts'

const bj = text => Date.parse(text + '+08:00')
const now = bj('2026-12-11T23:59:38') // Friday

test('extracts the schedule without losing business content', () => {
  for (const [text, label, subject] of [
    ['请帮我每天上午九点汇总昨天的订单', '每天 09:00', '汇总昨天的订单'],
    ['创建一个定时任务：每个工作日 9:30，生成订单日报', '工作日 09:30', '生成订单日报'],
    ['每周一下午两点半查上周订单并生成 PPT', '每周一 14:30', '查上周订单并生成 PPT'],
    ['帮我每月一号 ０８：０５ 查询上月销售额', '每月1日 08:05', '查询上月销售额'],
    ['定时生成每日运营报告，每周日晚上九点三十分', '每周日 21:30', '生成每日运营报告'],
    ['统计过去 7 天的订单，每天中午十二点。', '每天 12:00', '统计过去 7 天的订单'],
    ['每天9点查询今天的新增会员', '每天 09:00', '查询今天的新增会员'],
    ['每周一 9 点 30 分，在工作台创建报告', '每周一 09:30', '在工作台创建报告'],
    ['每天 0:00', '每天 00:00', '']
  ]) {
    const parsed = parseSchedule(text, now)
    assert.ok(parsed?.rule, text)
    assert.equal(describeSchedule(parsed.rule), label)
    assert.equal(parsed.subject, subject)
  }
})

test('calendar scheduling uses Beijing time and always returns a strictly later occurrence', () => {
  const work = parseSchedule('工作日早上9点检查订单', now).rule
  assert.equal(nextOccurrence(work, now), bj('2026-12-14T09:00'))
  assert.equal(nextOccurrence(work, bj('2026-12-11T09:00')), bj('2026-12-14T09:00'))
  const weekly = parseSchedule('每周日8点查看用户看板', now).rule
  assert.equal(nextOccurrence(weekly, now), bj('2026-12-13T08:00'))
  assert.equal(nextOccurrence(weekly, bj('2026-12-13T08:00')), bj('2026-12-20T08:00'))
  const daily = parseSchedule('每天0点汇总订单', now).rule
  assert.equal(nextOccurrence(daily, now), bj('2026-12-12T00:00'))
  assert.equal(nextOccurrence(daily, bj('2026-12-31T00:00')), bj('2027-01-01T00:00'))
})

test('monthly schedules skip months without the requested day', () => {
  const rule = parseSchedule('每月31号10点统计订单', now).rule
  assert.equal(nextOccurrence(rule, bj('2027-01-31T10:00')), bj('2027-03-31T10:00'))
  const leap = parseSchedule('每月二十九日10点统计订单', now).rule
  assert.equal(nextOccurrence(leap, bj('2028-02-01T00:00')), bj('2028-02-29T10:00'))
})

test('once schedules honor the actual delay, even across a day boundary', () => {
  const task = parseSchedule('请在1分钟后查询订单', now)
  assert.equal(task.subject, '查询订单')
  assert.equal(nextOccurrence(task.rule, now), now + 60_000)
  assert.equal(nextOccurrence(task.rule, now + 60_000), null)
  assert.equal(formatScheduleTime(now + 60_000), '2026-12-12 00:00')
  const tomorrow = parseSchedule('明天上午9点，提醒我开会', now)
  assert.equal(tomorrow.subject, '提醒我开会')
  assert.equal(tomorrow.rule.at, bj('2026-12-12T09:00'))
  assert.match(describeSchedule(tomorrow.rule), /2026-12-12 09:00/)
})

test('incomplete or ambiguous schedules are not silently converted to a different time', () => {
  for (const text of [
    '每天25点查询订单', '每周9点生成周报', '每月0号9点查询订单', '每月32号9点查询订单',
    '明天09:5查询订单', '每天09:60查询订单', '每天10:00:22查询订单', '每周一和周五9点生成报告',
    '每天上午9点和下午2点提醒我', '每个工作日发日报', '0分钟后提醒我',
    '1.5小时后提醒我', '-1分钟后提醒我', '每周12点发周报', '每周一 9:00、周五 9:00 生成报告',
    '今天上午9点查看订单', '每天上午15点分析订单', '每天9点或每周一8点生成报告'
  ]) assert.ok(parseSchedule(text, now)?.error, text)
})

test('ordinary business requests have no schedule', () => {
  for (const text of ['统计今天的订单', '把上周订单做成 PPT', '查看订单 12:00 到 15:00 的变化', '查询工作日的转化率', '查看我的定时任务'])
    assert.equal(parseSchedule(text, now), null, text)
})
