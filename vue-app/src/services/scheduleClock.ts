// 值为 Unix 毫秒。日历运算统一按北京时间，工作日按周一至周五演示。
type Clock = { hour: number; minute: number }
export type ScheduleRule =
  | { kind: 'once'; at: number }
  | ({ kind: 'daily' | 'weekdays' } & Clock)
  | ({ kind: 'weekly'; weekday: number } & Clock)
  | ({ kind: 'monthly'; day: number } & Clock)

type ParseResult = { rule: ScheduleRule; subject: string } | { error: string } | null
const minuteMs = 60_000
const dayMs = 1440 * minuteMs
const offset = 8 * 60 * minuteMs
const weekdays = '日一二三四五六'
const pad = (value: number) => String(value).padStart(2, '0')
const dayStart = (time: number) => Math.floor((time + offset) / dayMs) * dayMs - offset

export function formatScheduleTime(timestamp: number): string {
  return new Date(timestamp + offset).toISOString().slice(0, 16).replace('T', ' ')
}

function frequencyLabel(rule: Exclude<ScheduleRule, { kind: 'once' }>) {
  return rule.kind === 'weekly' ? '每周' + weekdays[rule.weekday]
    : rule.kind === 'monthly' ? '每月' + rule.day + '日'
      : rule.kind === 'weekdays' ? '工作日' : '每天'
}

function clockLabel(rule: Clock) {
  return pad(rule.hour) + ':' + pad(rule.minute)
}

export function describeSchedule(rule: ScheduleRule): string {
  if (rule.kind === 'once') return formatScheduleTime(rule.at) + '（单次）'
  return frequencyLabel(rule) + ' ' + clockLabel(rule)
}

// Keep the Beijing calendar date when the user changes only the time in a later turn.
export function scheduleParts(rule: ScheduleRule, now: number) {
  if (rule.kind !== 'once') return { frequency: frequencyLabel(rule), clock: clockLabel(rule) }
  const days = (dayStart(rule.at) - dayStart(now)) / dayMs
  return { frequency: ['今天', '明天', '后天'][days], clock: formatScheduleTime(rule.at).slice(-5) }
}

export function nextOccurrence(rule: ScheduleRule, after: number): number | null {
  if (rule.kind === 'once') return rule.at > after ? rule.at : null
  let at = dayStart(after) + (rule.hour * 60 + rule.minute) * minuteMs
  if (at <= after) at += dayMs
  // 即使指定每月 31 日，两次触发之间也不超过 62 天。不存在的日期直接跳过。
  for (let i = 0; i < 62; i++, at += dayMs) {
    const date = new Date(at + offset)
    const weekday = date.getUTCDay()
    if (rule.kind === 'daily'
      || (rule.kind === 'weekdays' && weekday > 0 && weekday < 6)
      || (rule.kind === 'weekly' && weekday === rule.weekday)
      || (rule.kind === 'monthly' && date.getUTCDate() === rule.day)) return at
  }
  return null
}

function numeral(value: string): number {
  if (/^\d+$/.test(value)) return Number(value)
  const digits = value.replace(/两/g, '二').replace(/〇/g, '零')
    .replace(/[零一二三四五六七八九]/g, token => String('零一二三四五六七八九'.indexOf(token)))
  const tens = /^([1-9]?)十([1-9]?)$/.exec(digits)
  if (tens) return Number(tens[1] || 1) * 10 + Number(tens[2] || 0)
  return /^\d{1,2}$/.test(digits) ? Number(digits) : NaN
}

// 将周期与紧跟的时刻配对，避免把“每天9点汇总今天订单”中的“今天”当成第二次触发。
const marker = /每(?:个)?(?:工作日|天|日|(?=早|晚)|(?:星期|周|礼拜)\s*([一二三四五六七日天]|[1-7](?![\d:：]))?|月(?:\s*([零〇一二两三四五六七八九十\d]+)\s*[号日])?)|工作日|[今明后][天日]|[今明](?=早|晚)/g
const clock = /^\s*(?:[的在于]\s*)?(?:北京时间\s*)?(?:(凌晨|早上?|上午|中午|下午|晚上?|傍晚)\s*)?([零〇一二两三四五六七八九十\d]+)\s*(?:[:：](\d{2})(?![\d:：])|[点时](?:钟|\s*(半|[一三13]刻|[零〇一二两三四五六七八九十\d]+\s*分|\d{1,2}(?!\d)))?)/
// Share the clock grammar with conversational setup. A daypart alone is a
// useful constraint, but is not an executable clock.
export function scheduleFragments(input: string) {
  return Array.from(input.matchAll(marker), match => {
    const rest = input.slice(match.index + match[0].length)
    const time = clock.exec(rest)?.[0] || ''
    const daypart = time ? '' : rest.match(/^\s*(凌晨|早上?|上午|中午|下午|晚上?|傍晚)/)?.[1] || ''
    const period = match[0].replace(/^每个/, '每').replace('每工作日', '工作日').replace(/星期|礼拜/, '周')
    const frequency = period === '每' || period === '每日' ? '每天'
      : period === '明' || period === '今' ? period + '天' : period
    const after = time ? rest.slice(time.length) : rest.trimStart().slice(daypart.length)
    const slot = daypart === '早' || daypart === '晚' ? daypart + '上' : daypart
    return { frequency, time, daypart: slot, before: input.slice(0, match.index), after }
  })
}

const relative = /(?<![零〇一二两三四五六七八九十\d.+-])([零〇一二两三四五六七八九十\d.+-]+)\s*(分钟|小时)后/g

function readClock(match: RegExpExecArray): Clock | null {
  const [, period, hours, numeric, spoken] = match
  let hour = numeral(hours)
  const minute = spoken === '半' ? 30
    : spoken === '一刻' || spoken === '1刻' ? 15
    : spoken === '三刻' || spoken === '3刻' ? 45
    : numeral(numeric || spoken?.replace(/\s*分$/, '') || '0')
  if (!(hour >= 0 && hour < 24 && minute >= 0 && minute < 60)) return null
  if (period === '凌晨' && hour > 6) return null
  if (period === '中午') {
    if (![11, 12, 1, 2, 13, 14].includes(hour)) return null
    if (hour < 11) hour += 12
  } else if (period && /下午|晚/.test(period)) {
    if (hour === 0 || hour === 12) return null
    if (hour < 12) hour += 12
  } else if (period && hour >= 12) return null
  return { hour, minute }
}

function subjectOf(text: string, start: number, length: number): string {
  const before = text.slice(0, start).replace(/(?:设置|在|于|北京时间|\s)+$/, '')
  return (before + text.slice(start + length))
    .replace(/^(?:[\s，,。；;：:]|请|帮我|麻烦|替我|帮忙|给我|(?:设置|创建|新增|添加)(?:一?个)?定时任务|定时(?:任务)?)+/, '')
    .replace(/(?:的?定时任务)?[\s，,。；;！!]*$/, '')
    .trim()
}

export function parseSchedule(text: string, now: number): ParseResult {
  const input = text.replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10))
  const multiple = { error: '请一次只指定一个执行时间。' }
  const invalid = { error: '请提供有效的执行时间，例如每天 09:00 或每周一 14:30。' }
  let result: ParseResult = null
  for (const match of input.matchAll(relative)) {
    if (result) return multiple
    const minutes = numeral(match[1]) * (match[2] === '小时' ? 60 : 1)
    const at = now + minutes * minuteMs
    if (!(minutes > 0 && Number.isFinite(new Date(at + offset).getTime()))) return invalid
    result = { rule: { kind: 'once', at }, subject: subjectOf(text, match.index, match[0].length) }
  }

  for (const match of input.matchAll(marker)) {
    const [prefix, week, day] = match
    const rest = input.slice(match.index + prefix.length)
    const time = clock.exec(rest)
    if (!time) {
      if (/^\s*(?:凌晨|早上?|上午|中午|下午|晚上?|傍晚)?\s*\d+\s*[:：]/.test(rest)) return invalid
      continue
    }
    const tail = rest.slice(time[0].length).replace(/^[\s、，,和或及至到~-]+(?:(?:周|星期)[一二三四五六日天])?/, '')
    if (result || clock.test(tail)) return multiple
    const parts = readClock(time)
    if (!parts) return invalid
    let rule: ScheduleRule
    if (prefix.includes('工作日')) rule = { kind: 'weekdays', ...parts }
    else if (/周|星期|礼拜/.test(prefix)) {
      if (!week) return { error: '请指定每周的哪一天，例如每周一 09:00。' }
      const weekday = /[日天七7]/.test(week) ? 0 : numeral(week)
      rule = { kind: 'weekly', weekday, ...parts }
    } else if (prefix.includes('月')) {
      const date = numeral(day || '')
      if (!(date >= 1 && date <= 31)) return { error: '请指定每月的日期，例如每月1号 09:00。' }
      rule = { kind: 'monthly', day: date, ...parts }
    } else if (prefix.startsWith('每')) rule = { kind: 'daily', ...parts }
    else {
      const days = '今明后'.indexOf(prefix[0])
      const at = dayStart(now) + days * dayMs + (parts.hour * 60 + parts.minute) * minuteMs
      if (at <= now) return { error: '这个时间已经过去，请指定一个将来的时间。' }
      rule = { kind: 'once', at }
    }
    result = { rule, subject: subjectOf(text, match.index, prefix.length + time[0].length) }
  }
  return result || (/每(?:个)?(?:工作日|周|星期|礼拜|天|日|月|早|晚)/.test(input) ? invalid : null)
}
