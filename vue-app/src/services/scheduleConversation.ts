import { describeSchedule, formatScheduleTime, parseSchedule } from './scheduleClock'
import { createTask, taskStatus, type ScheduledTask } from './scheduledTasks'

export type PendingCancellation = { id: string; createdAt: number; expires: number }
export type ScheduleReply = {
  text: string
  openList?: boolean
  pending?: PendingCancellation
  changed?: boolean
  createdId?: string
}
const example = '可以说“每天上午9点生成订单日报”，或“1分钟后提醒我查看回款”。'
const cancelExample = '请告诉我任务名称或编号，例如“取消订单日报”或“取消定时任务 T001”。'
const normalize = (text: string) => text.toLowerCase().replace(/[\s“”‘’「」"',，。！!：:]/g, '')
const label = (task: ScheduledTask) => `「${task.title}」${task.id}（${describeSchedule(task.rule)}）`
const isActive = (task: ScheduledTask) => taskStatus(task) === '进行中'

function findCandidates(tasks: ScheduledTask[], query: string, now: number) {
  const id = query.match(/\bT\d+\b/i)?.[0].toUpperCase()
  if (id) return tasks.filter(task => task.id === id)
  const time = parseSchedule(query, now)
  const timed = time && 'rule' in time
  const name = normalize(timed ? time.subject : query)
    .replace(/^(?:一下|掉|我的|我|这个|那个|的|名为|叫做|叫|编号|定时任务|任务|定时|计划|帮我|生成)+/, '')
    .replace(/(?:的?定时任务|的?任务|的?定时|的?计划|吧|了)+$/, '')
  if (!timed && !name) return []
  const pool = timed ? tasks.filter(t => describeSchedule(t.rule) === describeSchedule(time.rule)) : tasks
  const exact = pool.filter(t => normalize(t.title) === name || normalize(t.instruction) === name)
  return exact.length ? exact : pool.filter(t => normalize(t.title).includes(name) || normalize(t.instruction).includes(name))
}

// Only a second, explicit reply to a live turn may stop one identified schedule.
export function respondToSchedule(tasks: ScheduledTask[], raw: string, now: number, pending?: PendingCancellation): ScheduleReply | null {
  const text = raw.trim().replace(/[。！!\s]+$/, '').replace(/^(?:请|麻烦|帮我|给我|替我|帮忙|我想要|我想|我要)+/, '')
  if (!text) return null
  if (/^(?:确认取消|确定取消|确认停止|确认取消定时任务)$/.test(text)) {
    const task = pending && tasks.find(t => t.id === pending.id && t.createdAt === pending.createdAt)
    if (!task || !pending || pending.expires <= now || !isActive(task)) {
      return { text: '当前没有可确认的取消请求，任务没有变化。' + cancelExample }
    }
    task.nextAt = null
    task.cancelledAt = now
    return { text: `已取消${label(task)}。后续不再执行，历史记录和结果已保留。`, changed: true }
  }
  if (pending && /^(?:算了|不|不用|否|放弃|保留|继续执行|取消操作|先不|暂不|不要|不想|别)(?:取消)?(?:任务)?[了吧]?$/.test(text)) {
    return { text: '已保留原计划。' }
  }
  const mentionsSchedule = /定时任务|定时计划|定时提醒|计划任务/.test(text)
  const cancelling = /取消|停止|终止|撤销|关掉|关闭|删除|停掉/.test(text)
  const question = /[?？]|怎么|如何|是否|能否|能不能|[吗么]$|有哪些方式|举例|示例|介绍|解释/.test(text)
  if (pending && /^(?:好的?|是的|确定|确认)$/.test(text)) {
    return { text: '任务仍按原计划执行。如需停止，请回复“确认取消”。', pending }
  }
  if (/不要|别把|别取消|不想|先不|不再|不取消|暂不|不用|无需|不可|^别/.test(text)) {
    const scheduled = /定时|提醒|[日周月]报|每天|每周|每月|工作日|(?:取消|停止)\s*[Tt]\d+/.test(text)
    return mentionsSchedule || (cancelling && scheduled) ? { text: '没有更改定时任务。' } : null
  }
  const listRequest = mentionsSchedule && !/^(?:创建|设置|新增|添加)/.test(text)
    && (/^(?:我的|全部|所有|当前)?(?:定时任务|定时计划|计划任务)(?:列表|执行记录|记录|状态|情况|在哪[里儿]?|有哪些|有几个)?[?？]?$/.test(text)
      || /^(?:查|看|打开|展示|显示|列|我有|我还|有哪些|我目前|我创建的|我的|已取消的)/.test(text))
  if (listRequest && !/(?:每天|每周|工作日|每月|分钟后|小时后)/.test(text) && (!cancelling || /已取消/.test(text))) {
    return { text: `你的定时任务共 ${tasks.length} 项，${tasks.filter(isActive).length} 项进行中。点击任务名可以查看执行记录和结果。`, openList: true }
  }
  if (question && mentionsSchedule) return { text: example + ' 取消时，' + cancelExample + ' 我会先请你确认。' }
  const stop = /^(?:取消|停止|终止|撤销|关掉|关闭|删除|停掉)(.+)$/.exec(text)
    || /^(?:把|将)?(.+?)(?:取消掉?|撤销|停掉|关掉|停止)(?:吧|了)?$/.exec(text)
  if (stop) {
    const query = stop[1].replace(/^(?:把|将)/, '')
    if (/^(?:(?:这个|刚才的|刚刚的|我的|那个|上一个|刚创建的)?定时任务|(?:这个|刚才的|刚刚的|那个|上一个|刚创建的)任务)$/.test(query)) {
      return { text: ['需要取消哪一项？' + cancelExample, ...tasks.filter(isActive).slice(0, 5).map(label)].join('\n') }
    }
    const explicit = mentionsSchedule || /定时|[日周月]报|提醒|每天|每周|每月|工作日/.test(query)
      || /^(?:编号)?\s*[Tt]\d{3,}/.test(query)
    if (!explicit && /订单|下架|上架|发布|审批|授权|支付|采购|退款|导出|商品|申请/.test(query)
      && !tasks.some(t => normalize(t.title) === normalize(query))) return null
    if ((query.match(/[Tt]\d+/g)?.length || 0) > 1 || /全部|所有/.test(query)) {
      return { text: '请一次指定一项任务。' + cancelExample }
    }
    const matches = findCandidates(tasks, query, now)
    if (!matches.length && !explicit) return null
    const active = matches.filter(isActive)
    if (question) return { text: cancelExample }
    if (!active.length) return { text: matches.length
      ? `${label(matches[0])}${taskStatus(matches[0])}，无需取消。`
      : '没有找到匹配的进行中任务。' + cancelExample }
    if (active.length > 1 || (/和|以及|、/.test(query) && !matches.some(t => normalize(query) === normalize(t.title)))) {
      return { text: ['请指定一项任务，按编号回复，例如“取消 ' + active[0].id + '”。', ...active.slice(0, 5).map(label)].join('\n') }
    }
    const task = active[0]
    return {
      text: `要取消${label(task)}吗？取消后将停止后续执行，保留历史记录。请回复“确认取消”或“保留”。`,
      pending: { id: task.id, createdAt: task.createdAt, expires: now + 5 * 60000 }
    }
  }
  // A time mentioned as part of an ordinary business query isn't a request to set up a schedule.
  if (cancelling && !/取消率|取消量|取消订单数/.test(text)) return mentionsSchedule ? { text: cancelExample } : null
  if (question) return null
  const startsWithTime = /^(?:在|于|北京时间|从)?(?:每(?:个)?(?:天|日|早|晚|周|星期|月|工作日|礼拜)|工作日|[今明后][天日早晚]|[零〇一二两三四五六七八九十\d０-９]+(?:分钟|小时)后)/.test(text)
  if (!mentionsSchedule && !startsWithTime && !/^(?:定时|提醒我|请在|设置|安排|创建)|定时执行/.test(text)) return null
  if (!mentionsSchedule && /下架|上架|调价|删除|退款|支付|提交审批/.test(text) && !/提醒|汇总|查询|统计|生成|分析/.test(text)) return null
  if (!mentionsSchedule && !/(?:点|时|[:：][\d０-９]{2}|分钟后|提醒|推送|生成|定时)/.test(text)) return null
  if (text.length > 300) return { text: '请将定时任务描述精简到 300 字以内。' }
  const parsed = parseSchedule(text, now)
  if (!parsed) return mentionsSchedule ? { text: example } : null
  if ('error' in parsed) return { text: parsed.error }
  if (!mentionsSchedule && /^(?:的|之前|以前|前|到|至|之间)/.test(parsed.subject)) return null
  if (!parsed.subject || /^(?:的|执行|运行|创建|任务|执行任务)$/.test(parsed.subject)) return { text: '请一起说明执行时间和任务内容。' + example }
  if (!mentionsSchedule && !/提醒|汇总|推送|通知|发送|整理|统计|生成|查|总结|跟进|分析|监控|检查|输出|运行|执行|报告|[日周月]报|做|导出|制作|复盘|发给|更新|拉取/.test(parsed.subject)) return null
  const nextId = tasks.reduce((max, t) => Math.max(max, Number(t.id.slice(1))), 0) + 1
  const task = createTask('T' + String(nextId).padStart(3, '0'), parsed.subject, parsed.rule, now)
  const existing = tasks.find(t => isActive(t) && normalize(t.instruction) === normalize(task.instruction)
    && describeSchedule(t.rule) === describeSchedule(task.rule))
  if (existing) return { text: `${label(existing)} 已在进行中，没有重复创建。` }
  if (!task.nextAt) return { text: '请指定一个将来的执行时间。' }
  tasks.unshift(task)
  return {
    text: `已创建演示任务${label(task)}。下次执行时间为北京时间 ${formatScheduleTime(task.nextAt)}。\n仅在本浏览器模拟执行，不会发出真实通知或操作业务数据。需要停止时，告诉我“取消 ${task.id}”。`,
    changed: true,
    createdId: task.id
  }
}
