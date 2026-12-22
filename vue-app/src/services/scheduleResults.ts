import { describeSchedule, formatScheduleTime, parseSchedule } from './scheduleClock'
import { trialSummary } from './scheduleTrial'
import { taskStatus, type ScheduledTask } from './scheduledTasks'

export const normalize = (text: string) => text.toLowerCase().replace(/[\s“”‘’「」"',，。！!：:]/g, '')
export const label = (task: ScheduledTask) => `「${task.title}」${task.id}（${describeSchedule(task.rule)}）`

export function findCandidates(tasks: ScheduledTask[], query: string, now: number) {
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

// Match result requests only. An ordinary order lookup must not match “订单日报” by substring.
const resultWord = /(?:执行|试运行|运行)?(?:结果|记录|产物)|执行历史|运行历史/
const recentCount = /(?:最近|近|前)\s*(\d+|[一二两三四五六七八九十几])\s*[次条]/
const resultStatus = (task: ScheduledTask) => task.cancelledAt != null ? '已停用（已取消）' : taskStatus(task)
const history = /历史|全部|所有|记录/
const latest = /最近一次|最新|上次|上一次|最后一次|最近|刚才/
const digits: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 几: 3 }

export function scheduleResults(tasks: ScheduledTask[], text: string, now: number): string | null {
  if (!resultWord.test(text) || /^(?:取消|停用|删除|关闭|配置|设置|创建|新建|添加|安排|生成|每|工作日|定时执行)/.test(text)) return null
  const count = text.match(recentCount)?.[1]
  const allRuns = history.test(text) && !latest.test(text)
  const limit = count ? digits[count] || Number(count) : allRuns ? Infinity : 1
  const query = text.replace(/^(?:查看|查查|查询|查|看看|看|打开|展示|显示|列出|告诉我)(?:一下)?/, '')
    .replace(recentCount, '').replace(latest, '').replace(resultWord, '')
    .replace(/(?:我的|定时任务|定时计划|计划任务|已停用|已取消|历史|所有|全部|[?？\s])/g, '')
    .replace(/^(?:的|任务|编号)+|(?:的|是什么|怎么样|如何|有哪些|呢|吗|吧)+$/g, '')
  if (!query) return null
  const ids = text.match(/\bT\d{3,}\b/gi) || []
  if (ids.length > 1) return '请一次查询一项定时任务，例如“查询 T001 的执行结果”。'
  const explicit = /定时任务|定时计划|计划任务/.test(text) || /^T\d{3,}$/i.test(query)
  const matches = findCandidates(tasks, query, now)
  if (!explicit && !matches.some(t => normalize(t.title) === normalize(query) || normalize(t.instruction) === normalize(query))) {
    if (!/[日周月]报/.test(query) || !/执行|运行|最近|上次|历史/.test(text)) return null
  }
  if (!matches.length) return '没有找到匹配的定时任务。请核对任务名称或编号，也可以说“查看我的定时任务”。'
  if (matches.length > 1) {
    return ['有多项任务匹配，请按编号查询，例如“查询 ' + matches[0].id + ' 的执行结果”。',
      ...matches.map(task => label(task) + ' · ' + resultStatus(task))].join('\n')
  }
  const task = matches[0]
  const title = label(task) + ' · ' + resultStatus(task)
  if (/试运行/.test(text)) {
    return task.approvedTrial ? [title, ...trialSummary(task.approvedTrial)].join('\n') : title + '\n没有已确认的试运行记录。'
  }
  if (!task.runs.length) {
    const next = task.nextAt ? '下次执行时间为北京时间 ' + formatScheduleTime(task.nextAt) + '。' : ''
    return title + '\n尚无执行记录。' + next
  }
  if (limit < 1) return '请指定要查看的执行次数，例如“' + task.id + ' 最近3次执行记录”。'
  const runs = task.runs.slice(0, limit)
  const heading = limit === 1 ? '最近一次执行结果' : '最近 ' + runs.length + ' 次执行记录'
  return [title, heading + '（北京时间 · 模拟结果）', ...runs.map(run => formatScheduleTime(run.at) + '　' + run.output)].join('\n')
}
