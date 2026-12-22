import { describeSchedule, formatScheduleTime } from './scheduleClock'
import { abandonsSetup, configureSchedule, isScheduleEdit, startsSetup, type ScheduleDraft } from './scheduleSetup'
import { scheduleQuery, type ScheduleRequest } from './scheduleQueries'
import { findCandidates, label, normalize, scheduleResults } from './scheduleResults'
import type { ScheduleTrial } from './scheduleTrial'
import { createTask, taskStatus, type ScheduledTask } from './scheduledTasks'

export type PendingCancellation = { action?: '取消' | '停用'; id: string; createdAt: number; expires: number }
export type ScheduleReply = {
  text: string
  openList?: boolean
  pending?: PendingCancellation
  setup?: ScheduleDraft
  changed?: boolean
  createdId?: string
}
const example = '可以说“每天上午9点生成订单日报”，或“1分钟后提醒我查看回款”。'
const cancelExample = (action: string) => '请告诉我任务名称或编号，例如“' + action + '订单日报”或“' + action + '定时任务 T001”。'
const isActive = (task: ScheduledTask) => taskStatus(task) === '进行中'

// Only a second, explicit reply to a live turn may stop one identified schedule.
export function respondToSchedule(tasks: ScheduledTask[], raw: string, now: number, pending?: PendingCancellation, setup?: ScheduleDraft): ScheduleReply | null {
  const text = raw.trim().replace(/[。！!\s]+$/, '').replace(/^(?:请|麻烦|帮我|给我|替我|帮忙|我想要|我想|我要)+/, '')
  if (!text) return null
  const action = text.includes('停用') ? '停用' : '取消'
  const targetHint = cancelExample(action)
  if (/^(?:确认取消|确定取消|确认停止|确认取消定时任务|(?:确认|确定)停用(?:定时任务)?)$/.test(text)) {
    const task = pending && tasks.find(t => t.id === pending.id && t.createdAt === pending.createdAt)
    if (!task || !pending || pending.expires <= now || !isActive(task)) {
      return { text: '当前没有可确认的' + action + '请求，任务没有变化。' + targetHint }
    }
    task.nextAt = null
    task.cancelledAt = now
    return { text: `已${action}${label(task)}。后续不再执行，历史记录和结果已保留。`, changed: true }
  }
  if (pending && /^(?:算了|不|不用|否|放弃|保留|继续执行|取消操作|先不|暂不|不要|不想|别|取消)(?:取消|停用)?(?:任务)?[了吧]?$/.test(text)) {
    return { text: '已保留原计划。' }
  }
  if (setup && abandonsSetup(text)) return { text: '已放弃本次配置，没有创建任务。' }
  const mentionsSchedule = /定时任务|定时计划|定时提醒|计划任务/.test(text)
  const cancelling = /取消|停用|停止|终止|撤销|关掉|关闭|删除|停掉/.test(text)
  const question = /[?？]|怎么|如何|是否|能否|能不能|[吗么]$|有哪些方式|举例|示例|介绍|解释/.test(text)
  if (pending && /^(?:好的?|是的|确定|确认)$/.test(text)) {
    return { text: '任务仍按原计划执行。如需停止，请回复“确认' + (pending.action || '取消') + '”。', pending }
  }
  if (/不要|别创建|别设置|别给我|别把|别取消|不想|先不|不再|不取消|不停用|别停用|暂时?不|不用|无需|不可|^别/.test(text)) {
    const scheduled = /定时|提醒|[日周月]报|每天|每周|每月|工作日|(?:取消|停用|停止|把|将)\s*[Tt]\d+/.test(text)
    return mentionsSchedule || (cancelling ? scheduled : pending || setup) ? { text: '没有更改定时任务。' } : null
  }
  const results = scheduleResults(tasks, text, now)
  if (results) return { text: results }
  const listRequest = mentionsSchedule && !/^(?:创建|设置|新增|添加)/.test(text)
    && (/^(?:我的|全部|所有|当前)?(?:定时任务|定时计划|计划任务)(?:列表|执行记录|记录|状态|情况|在哪[里儿]?|有哪些|有几个)?[?？]?$/.test(text)
      || /^(?:查|看|打开|展示|显示|列|我有|我还|有哪些|我目前|我创建的|我的|已取消的|已停用的)/.test(text))
  if (listRequest && !/(?:每天|每周|工作日|每月|分钟后|小时后)/.test(text) && (!cancelling || /已取消|已停用/.test(text))) {
    return { text: `你的定时任务共 ${tasks.length} 项，${tasks.filter(isActive).length} 项进行中。可以说“查询 T001 的执行结果”或“停用 T001”。`, openList: true }
  }
  if (text.length > 300 && (setup || mentionsSchedule || /^(?:每|工作日|明早|明天|提醒我)/.test(text))) return { text: '请将定时任务描述精简到 300 字以内。' }
  if (!cancelling || /取消率|取消量|取消订单数/.test(text)) {
    const request = scheduleQuery(text, now)
    // A time-only reply edits the current draft. Do not turn “改成” into a new task title.
    const editing = setup && (isScheduleEdit(text) || (!request?.instruction && request?.rule && !startsSetup(text)))
    if (request && (!editing || request.error)) return handleSetup(tasks, text, now, setup, request)
  }
  if (question && setup && mentionsSchedule) {
    return { text: '可以补充任务内容和执行时间，也可以回复“放弃配置”。', setup: { ...setup, trial: undefined, reviewAt: undefined } }
  }
  if (question && mentionsSchedule) return { text: example + ' ' + action + '时，' + targetHint + ' 我会先请你确认。' }
  const stop = /^(?:取消|停用|停止|终止|撤销|关掉|关闭|删除|停掉)(.+)$/.exec(text)
    || /^(?:把|将)?(.+?)(?:取消掉?|停用|撤销|停掉|关掉|停止)(?:吧|了)?$/.exec(text)
  if (text === '停用') return { text: targetHint }
  if (stop) {
    const query = stop[1].replace(/^(?:把|将)/, '')
    if (/^(?:(?:这个|刚才的|刚刚的|我的|那个|上一个|刚创建的)?定时任务|(?:这个|刚才的|刚刚的|那个|上一个|刚创建的)任务)$/.test(query)) {
      return { text: ['需要' + action + '哪一项？' + targetHint, ...tasks.filter(isActive).slice(0, 5).map(label)].join('\n') }
    }
    if (!mentionsSchedule && /^(?:商品|订单|账号|用户|会员|活动|审批|优惠券|渠道|权限)\s*T\d+/i.test(query.trim())) return null
    const explicit = mentionsSchedule || /定时|[日周月]报|提醒|每天|每周|每月|工作日/.test(query)
      || /^(?:编号)?\s*[Tt]\d{3,}/.test(query)
    if (!explicit && /订单|下架|上架|发布|审批|授权|支付|采购|退款|导出|商品|申请/.test(query)
      && !tasks.some(t => normalize(t.title) === normalize(query))) return null
    if ((query.match(/[Tt]\d+/g)?.length || 0) > 1 || /全部|所有/.test(query)) {
      return { text: '请一次指定一项任务。' + targetHint }
    }
    const matches = findCandidates(tasks, query, now)
    if (!matches.length && !explicit) return null
    const active = matches.filter(isActive)
    if (question) return { text: targetHint }
    if (!active.length) return { text: matches.length
      ? `${label(matches[0])}${taskStatus(matches[0])}，无需${action}。`
      : '没有找到匹配的进行中任务。' + targetHint }
    if (active.length > 1 || (/和|以及|、/.test(query) && !matches.some(t => normalize(query) === normalize(t.title)))) {
      return { text: ['请指定一项任务，按编号回复，例如“' + action + ' ' + active[0].id + '”。', ...active.slice(0, 5).map(label)].join('\n') }
    }
    const task = active[0]
    return {
      text: `要${action}${label(task)}吗？${action}后将停止后续执行，保留历史记录。请回复“确认${action}”或“保留”。`,
      pending: { action, id: task.id, createdAt: task.createdAt, expires: now + 5 * 60000 }
    }
  }
  // A time mentioned as part of an ordinary business query isn't a request to set up a schedule.
  if (cancelling && !/取消率|取消量|取消订单数/.test(text)) return mentionsSchedule ? { text: targetHint } : null
  if (question) return null
  if (setup && /^(?:打开|跳转|切换到|进入|现在就查|立即查询)/.test(text)) return null
  if (setup || startsSetup(text)) return handleSetup(tasks, text, now, setup)
  return mentionsSchedule ? { text: example } : null
}

function handleSetup(tasks: ScheduledTask[], text: string, now: number, setup?: ScheduleDraft, request?: ScheduleRequest): ScheduleReply {
  const turn = configureSchedule(text, now, setup, request)
  return 'text' in turn ? turn : saveSchedule(tasks, turn.instruction, turn.rule, turn.trial, now)
}

function saveSchedule(tasks: ScheduledTask[], instruction: string, rule: ScheduledTask['rule'], trial: ScheduleTrial, now: number): ScheduleReply {
  const nextId = tasks.reduce((max, t) => Math.max(max, Number(t.id.slice(1))), 0) + 1
  const task = createTask('T' + String(nextId).padStart(3, '0'), instruction, rule, now)
  const existing = tasks.find(t => isActive(t) && normalize(t.instruction) === normalize(task.instruction)
    && describeSchedule(t.rule) === describeSchedule(task.rule))
  if (existing) return { text: `${label(existing)} 已在进行中，没有重复创建。` }
  if (!task.nextAt) return { text: '请指定一个将来的执行时间。' }
  task.approvedTrial = trial
  tasks.unshift(task)
  return {
    text: `已创建演示任务${label(task)}。下次执行时间为北京时间 ${formatScheduleTime(task.nextAt)}。\n仅在本浏览器模拟执行，不会发出真实通知或操作业务数据。需要停止时，告诉我“停用 ${task.id}”。`,
    changed: true,
    createdId: task.id
  }
}
