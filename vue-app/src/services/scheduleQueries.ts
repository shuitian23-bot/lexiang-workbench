import { parseSchedule, scheduleFragments, scheduleParts, type ScheduleRule } from './scheduleClock'

export type ScheduleRequest = {
  instruction?: string
  rule?: ScheduleRule
  frequency?: string
  clock?: string
  daypart?: string
  error?: string
}

export const setupPrefix = /^(?:(?:新建|创建|新增|添加|设置|配置|安排|设定|设|建|定)(?:一下)?\s*(?:一?个|一项)?(?:新的?)?\s*(?:定时任务|定时计划|计划任务|定时提醒)|定时任务配置)[，,：:\s]*/
const polite = /^(?:[，,\s]|你|您|能不能|能否|能|可以|麻烦|请|帮我|替我|帮忙|给我|为我|让你|我希望|我想要?|我要|希望|以后|今后|从今天起|从现在起|记得|都要|都|定点|自动|准时|固定|定时|定期)+/
const action = /^(?:提醒|通知|汇总|统计|查|生成|整理|分析|检查|看一下|看下|监控|总结|复盘|导出|制作|输出|拉取|执行|运行|跟进|做|更新|出一份|给我|发送|推送|收到|告诉我|报一下|发(?!货|布|票|生|现|放|出|件|起|展|往|送记录))/
const hasScheduledAction = /发(?:给我|我|一下|库存|订单|销售|线索|日报|周报|月报)|发送|提醒|通知|推送|汇总|统计|检查|查询|生成|整理|分析|监控/
const intervalPattern = /每隔?(?:[零一二两三四五六七八九十\d]+个?)?(?:分钟|小时|周末|季度?|年)|每隔?[零一二两三四五六七八九十\d]+(?:天|周|个月)|隔天|隔日/
const calendarPattern = /每月(?:底|末|最后一天|第.+?个工作日)|每周[一二三四五六日天][、和至到](?:周)?[一二三四五六日天]/
const timeToken = /[零〇一二两三四五六七八九十\d]+\s*(?:[点时]|[:：]\d|分钟后|小时后)/
const delivery = /^(?:发送|推送|发|收到|告诉我|报一下)\s*(?:给我|我)?\s*(?:一下|一份|一条|一次|下|个)?\s*/
const tailDelivery = /(?:给我(?:推送|发送|发)|(?:推送|发送|发)(?:给我|我))(?:一下|一份|下)?$/
const contentSuffix = /(?:并且|并|然后|再|设置为|设为|[，,\s])+$/
const clean = (value: string) => value.trim().replace(polite, '').replace(/[，,\s]+$/, '')

function instructionFor(body: string) {
  const content = clean(body).replace(/的定时任务$/, '')
  if (tailDelivery.test(content) || /.+(?:设置为|设为)(?:推送|发送)$/.test(content)) {
    const what = content.replace(/^(?:把|将)/, '').replace(tailDelivery, '').replace(/(设置为|设为)(?:推送|发送)$/, '').replace(contentSuffix, '')
    return what ? (action.test(what) ? what : '推送' + what) : undefined
  }
  if (delivery.test(content)) {
    const what = content.replace(delivery, '')
    return what ? '推送' + what : undefined
  }
  return content || undefined
}

// Identify requests by the relationship between action and schedule, not by
// topic. In “统计每天的订单” the period describes the data, not the action.
export function scheduleQuery(text: string, now: number): ScheduleRequest | null {
  if (text.length > 300 || /如何|怎么|是否|为什么|哪些|什么|哪儿|哪里|举例|说明|示例|还在|发过|发了|过吗|任务的?状态|执行记录|执行结果|试运行结果/.test(text)) return null
  const request = text.replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10))
    .replace(/(?:可以吗|好吗|行吗|吧|吗)?[?？\s]*$/, '')
    .replace(/^(?:可以|能不能|能否|你|您|麻烦|请|帮我|给我|替我|帮忙|我希望|我想要?|我要|希望)+/, '')
    .replace(/每个?月的?(?=[零一二两三四五六七八九十\d]+[号日]|底|末|最后|第)/, '每月')
    .replace(/每个?(?:星期|周)的?周(?=[一二三四五六日天])/, '每周')
    .replace(/^(?:设置?|创建|安排|定)(?:一?个)?(?=每|工作日)/, '')
    .replace(/(?:每)?(?:星期|周)一(?:到|至)(?:星期|周)?五/, '工作日')
    .replace(/每个周末/, '每周末')
    .replace(/^半个?小时后/, '30分钟后')
    .replace(/^一刻钟后/, '15分钟后')
  const explicit = setupPrefix.test(request) || /^(?:定时|定期)(?!任务|计划)|^(?:设置?|创建|添加|安排)(?:一?个)?提醒/.test(request)
  const reminder = /^(?:设置?|创建|添加|安排)(?:一?个)?(?:定时)?提醒/.test(request)
  const input = clean(request.replace(setupPrefix, '').replace(/^(?:设置?|创建|添加|安排)(?:一?个)?提醒[，,：:\s]*/, ''))
    .replace(/^(?:设置?|安排|设定|在|于|北京时间)(?=每|工作日|明|今|后天|.+后提醒)/, '')
  const subject = (body: string) => reminder ? '提醒我' + clean(body) : instructionFor(body)
  if (/^(?:取消|停用|停止|删除|撤销)|(?:吗|么|了|成功没|了没|没有|没)$|(?:生成|发出|发送|推送|汇总|统计)的/.test(input)) return null
  if (/下架|上架|调价|删除|退款|支付|提交审批/.test(input) && !/提醒|汇总|查询|统计|生成|分析/.test(input)) return null
  if (!explicit && /(?:分钟|小时)后的/.test(input)) return null
  const interval = intervalPattern.exec(input) || calendarPattern.exec(input)
  if (interval) {
    const rest = clean(input.slice(interval.index + interval[0].length))
    if (!explicit && !action.test(rest) && (!hasScheduledAction.test(rest) || rest.startsWith('的'))) return null
    const instruction = action.test(rest) ? subject(rest) : undefined
    return { instruction, error: '暂不支持这个周期。请改为每天、工作日、每周指定一天或每月指定一天，并告诉我执行时间。' }
  }
  const fragments = scheduleFragments(input)
  const periods = fragments.filter(item => /^(?:每|工作日)/.test(item.frequency))
  if (periods.length > 1 && periods.slice(1).some(item => /[和或及、]$/.test(item.before.trimEnd())) && hasScheduledAction.test(input)) {
    return { error: '请一次只指定一个执行周期。需要多个周期时，请分别创建定时任务。' }
  }
  const part = fragments.find(item => item.time) || periods[0] || fragments[0]
  if (!part || /(?:分钟|小时)后/.test(input)) {
    if (/(?:分钟|小时)后/.test(input) && (explicit || /提醒|通知|推送|发给我|生成|查询|汇总|检查|统计/.test(input))) {
      const parsed = parseSchedule(input, now)
      if (parsed) return 'error' in parsed ? parsed : { rule: parsed.rule, instruction: subject(parsed.subject) }
    }
    return explicit ? { instruction: subject(input) } : null
  }
  const { frequency, daypart, before, after, time } = part
  const left = clean(before).replace(/(?:固定在|安排在|在|于)$/, '')
  const right = clean(after)
  const recurring = /^(每|工作日)/.test(frequency)
  if (!explicit && (/^(?:的|之前|以前|前|到|至|之间|以来|之后的)/.test(right)
    || (!recurring && !time && (!/提醒/.test(input) || /^今/.test(frequency))))) return null
  if (explicit && !time && left && action.test(left) && !action.test(right)) return { instruction: subject(input) }
  const inverted = tailDelivery.test(right) || /^(把|将).+/.test(right) && /发我|给我/.test(right)
  if ((timeToken.test(right) || timeToken.test(left)) && hasScheduledAction.test(input)) {
    return { error: '请一次只指定一个执行时间。' }
  }
  const report = time && recurring && !left && /(?:日报|周报|月报|报告)$/.test(right)
  const hasAction = action.test(right) || report || inverted || /^提醒我?$/.test(left) || (action.test(left) && (!right || /[，,]\s*$/.test(before)))
  if (!explicit && !hasAction && !(time && !left && !right)) return null
  if (!explicit && !time && left && !inverted && !/^提醒我?$/.test(left) && !/[，,]\s*$/.test(before)) return null
  if (fragments.filter(item => item.time).length > 1) {
    return { error: '请一次只指定一个执行时间。' }
  }
  const instruction = subject((report && !action.test(right) && !inverted ? '生成' : '') + left + right)
  const incomplete = frequency === '每周' || frequency === '每月'
  if (!time) return { instruction, frequency, daypart }
  // Validate a clock supplied before the weekday / day of month. Never use
  // the temporary day as an executable rule.
  const parsed = parseSchedule((incomplete ? '每天' : frequency) + ' ' + time, now)
  if (!parsed || 'error' in parsed) return { instruction, error: parsed?.error || '请指定有效的执行时间。' }
  if (incomplete) return { instruction, frequency, clock: scheduleParts(parsed.rule, now).clock }
  return { instruction, rule: parsed.rule }
}
