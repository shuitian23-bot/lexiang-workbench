import { describeSchedule, formatScheduleTime, nextOccurrence, parseSchedule, scheduleParts, type ScheduleRule } from './scheduleClock'
import { setupPrefix as start, type ScheduleRequest } from './scheduleQueries'
import { runScheduleTrial, sameScope, trialSummary, type ScheduleTrial } from './scheduleTrial'

// Only the current conversation owns the draft. Persist a task only after a reviewed plan is confirmed.
export type ScheduleDraft = Omit<ScheduleRequest, 'error'> & {
  reviewAt?: number
  trial?: ScheduleTrial
  expires: number
}
type SetupTurn = { text: string; setup?: ScheduleDraft } | { instruction: string; rule: ScheduleRule; trial: ScheduleTrial }
const confirm = /^(?:确认|确定)(?:本次)?(?:试运行结果|执行结果|结果|创建|配置|保存)?(?:并保存|并创建)?(?:定时任务)?$/
const frequency = /^(?:每(?:个)?(?:工作日|天|日|(?:周|星期|礼拜)[一二三四五六日天1-7]|月[零〇一二两三四五六七八九十\d]+[日号])|工作日|[今明后][天日])/
const clock = /^(?:(?:凌晨|早上?|上午|中午|下午|晚上?|傍晚)\s*)?[零〇一二两三四五六七八九十\d０-９]+\s*[点时:：]/
const edit = /^(?:(?:把|将)?(?:任务内容|任务|内容|执行时间|时间|频率|周期))?(?:修改为|调整到|调整为|换到|改成|改为|改到|换成|设为|设置为|是|为|[：:])\s*/
export const isScheduleEdit = (text: string) => edit.test(text)
const action = /^(?:提醒|汇总|统计|查询|生成|推送|整理|发送|分析|检查|导出|监控|总结|复盘|查看|制作|输出|拉取)/
const timeHint = /[零〇一二两三四五六七八九十\d０-９]\s*(?:[点时:：]|分钟后|小时后)/

export const missingInstruction = (value: string) =>
  /^(?:的|执行|运行|创建|任务|执行任务|执行一次|定时任务|定时提醒|提醒我?|推送|发给我|帮我|好|好的|确认|确定|可以)?[了吧啊呀]?$/.test(value.trim())
const askTime = '希望什么时候执行？例如“每天上午9点”“每周一14:30”或“10分钟后”。'
const askContent = '你希望我定时做什么？例如“汇总昨日订单并生成日报”。'

export const startsSetup = (text: string) => start.test(text) || /^(?:确认|确定)(?:创建|试运行结果|执行结果)(?:定时任务)?$/.test(text)
export const abandonsSetup = (text: string) => /^(?:取消|退出|结束|停止|放弃|不确认|不保存|不|暂不|先不|不用|不要|算了)(?:本次|这次)?(?:配置|设置|创建|新建|操作)?[了吧]?$/.test(text)

function prompt(draft: ScheduleDraft, now: number): SetupTurn {
  const { instruction, rule, frequency, clock } = draft
  if (!rule && (frequency || clock)) {
    const verb = instruction?.startsWith('推送') ? '发送' : '执行'
    const intro = instruction ? '我会为你配置「' + instruction + '」的定时任务。' : ''
    const slot = draft.daypart || ''
    const exampleTime = (slot || '上午') + (/下午|凌晨/.test(slot) ? '3点' : slot === '中午' ? '12点' : slot === '傍晚' ? '6点' : '9点')
    if (frequency === '每周' || frequency === '每月') {
      const weekly = frequency === '每周'
      const date = weekly ? '每周几' : '每月几号'
      const example = weekly ? '周一' : '1号'
      const question = clock ? '已记下 ' + clock + '，' + date + verb : date + '、' + slot + '几点' + verb
      return { text: intro + question + '？例如“' + example + (clock ? '' : exampleTime) + '”。', setup: draft }
    }
    const question = frequency ? frequency + slot + '几点' + verb + '？例如“' + exampleTime + '”。'
      : clock + ' 在哪天执行？例如“每天”或“每周一”。'
    return { text: intro + question, setup: draft }
  }
  if (!instruction) {
    const intro = rule ? '执行时间为北京时间 ' + describeSchedule(rule) + '。' : '**配置定时任务**\n'
    return { text: intro + askContent + '\n也可以一起说出执行时间，或回复“放弃配置”。', setup: draft }
  }
  const next = rule && nextOccurrence(rule, now)
  if (!rule || !next) {
    return {
      text: (rule ? '原定时间已过。' : '') + '已记下「' + instruction + '」。' + askTime,
      setup: { ...draft, rule: undefined }
    }
  }
  const trial = runScheduleTrial(instruction, now)
  return {
    text: [
      '**定时任务试运行**　' + instruction,
      describeSchedule(rule) + ' · 北京时间，下次 ' + formatScheduleTime(next),
      ...trialSummary(trial),
      trial.period ? '后续仅按上述范围执行，日期随执行日更新。' : '后续仅使用上述内容和 Skill。',
      '请核对结果、数据范围和 Skill。回复“确认创建”保存，或说明要修改的内容。'
    ].join('\n'),
    setup: { ...draft, reviewAt: next, trial }
  }
}

export function configureSchedule(text: string, now: number, previous?: ScheduleDraft, request?: ScheduleRequest): SetupTurn {
  const live = previous && previous.expires > now ? previous : undefined
  const draft: ScheduleDraft = { ...(start.test(text) ? undefined : live), expires: now + 15 * 60_000, reviewAt: undefined, trial: undefined }
  if (confirm.test(text)) {
    if (!live) return { text: '当前没有待确认的定时任务。请说“配置定时任务”重新开始。' }
    if (live.instruction && live.rule && live.trial && live.reviewAt && live.reviewAt > now) {
      const latest = runScheduleTrial(live.instruction, now)
      if (sameScope(live.trial, latest) && live.trial.dates === latest.dates && live.trial.output === latest.output) {
        return { instruction: live.instruction, rule: live.rule, trial: live.trial }
      }
    }
    return prompt(draft, now)
  }
  if (request) {
    const { error, ...fields } = request
    const next = { ...fields, expires: draft.expires }
    if (error) return { text: error, setup: next }
    if (!fields.instruction && fields.rule && draft.instruction && !start.test(text)) next.instruction = draft.instruction
    if (next.instruction && missingInstruction(next.instruction)) next.instruction = undefined
    return prompt(next, now)
  }
  if (previous && !live && !start.test(text)) return { text: '上次配置已过期，未创建任务。请说“配置定时任务”重新开始。' }
  let input = text.replace(start, '').replace(edit, '').trim()
    .replace(/^(?:那就|就|那|改在)(?=每|周|工作日|明天|上午|早|下午|晚上?|中午|[零〇一二两三四五六七八九十\d])/, '')
    .replace(/(?:发给我|发送|发|推送)?(?:就可以了?|就行了?|即可|吧)$/, '')
  if (draft.frequency === '每周' && /^(周|星期|礼拜)[一二三四五六七日天1-7]/.test(input)) input = '每' + input
  if (draft.frequency === '每月' && /^[零〇一二两三四五六七八九十\d]+[日号]/.test(input)) input = '每月' + input
  // Inherit an incomplete daypart even if the user repeats the frequency
  // (“每天下午” → “每天3点”) or supplies the missing weekday (“周二三点”).
  if (draft.daypart) {
    const prefix = input.match(frequency)?.[0] || ''
    const rest = input.slice(prefix.length).trimStart()
    if (clock.test(rest) && !/^(?:凌晨|早|上午|中午|下午|晚|傍晚|1[3-9]|2[0-3]|十[三四五六七八九]|二十)/.test(rest)) {
      input = prefix + draft.daypart + rest
    }
  }
  if ((draft.frequency === '每周' || draft.frequency === '每月') && clock.test(input)) {
    const check = parseSchedule('每天 ' + input, now)
    if (!check || 'error' in check || check.subject) return { text: '请指定一个有效时间。' + askTime, setup: draft }
    return prompt({ ...draft, clock: scheduleParts(check.rule, now).clock, daypart: undefined }, now)
  }
  if (missingInstruction(input)) return prompt(draft, now)
  if (input.length > 300) return { text: '请将定时任务描述精简到 300 字以内。', setup: draft }

  // Users may give the frequency and time in separate turns, or change just one before saving.
  const period = input.match(frequency)?.[0]
  const rest = period && input.slice(period.length).replace(/^[，,\s]+/, '')
  const previousTime = draft.rule ? scheduleParts(draft.rule, now) : draft
  let expression = input
  if (clock.test(input)) {
    const prefix = previousTime.frequency
    if (prefix) expression = prefix + ' ' + input
    else {
      const parsed = parseSchedule('每天 ' + input, now)
      if (!parsed || 'error' in parsed) return { text: parsed?.error || askTime, setup: draft }
      return prompt({
        expires: draft.expires, clock: scheduleParts(parsed.rule, now).clock,
        instruction: missingInstruction(parsed.subject) ? draft.instruction : parsed.subject
      }, now)
    }
  } else if (period && (!rest || action.test(rest)) && !timeHint.test(rest || '')) {
    const time = previousTime.clock
    if (!time) return prompt({
      expires: draft.expires, frequency: period, daypart: draft.daypart,
      instruction: rest && !missingInstruction(rest) ? rest : draft.instruction
    }, now)
    expression = period + ' ' + time + (rest || '')
  }
  // “生成每日销售报告” describes the result. It doesn't replace a time provided in an earlier turn.
  const parsed = action.test(expression) && !timeHint.test(expression) ? null : parseSchedule(expression, now)
  if (parsed && 'error' in parsed) return { text: parsed.error, setup: { ...draft, rule: undefined } }
  if (parsed) {
    const onlyTime = missingInstruction(parsed.subject) || /^(?:就行了?|即可|左右|准时|发给我|发|发送|推送)(?:吧)?$/.test(parsed.subject)
    if (!onlyTime && draft.instruction && !action.test(parsed.subject) && !edit.test(text)) {
      return { text: '请单独说明执行时间，或用“内容改为…”修改任务。', setup: { ...draft, rule: undefined } }
    }
    const instruction = onlyTime ? draft.instruction : parsed.subject
    return prompt({ expires: draft.expires, instruction, rule: parsed.rule }, now)
  }
  if (/^(?:每|下周|周[一二三四五六日天]|星期|早上|上午|中午|下午|晚上|隔|今天|明天|后天|\d+分钟|\d+小时)/.test(input) || /^(?:把|将)?(?:执行时间|时间|频率|周期)/.test(text)) {
    return { text: '还没有识别出执行时间。' + askTime, setup: { ...draft, rule: undefined } }
  }
  if (draft.instruction && !edit.test(text) && !start.test(text)) {
    if (!draft.rule) return { text: '还没有识别出执行时间。' + askTime, setup: draft }
    return { text: '请说明要修改的时间或任务内容，例如“改成下午5点”或“内容改为汇总昨日订单”。', setup: { ...draft, rule: undefined } }
  }
  return prompt({ ...draft, instruction: input }, now)
}
