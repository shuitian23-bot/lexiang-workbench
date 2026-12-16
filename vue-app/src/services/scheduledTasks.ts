import { formatScheduleTime, nextOccurrence, type ScheduleRule } from './scheduleClock'

export type TaskRun = { at: number; output: string }
export type ScheduledTask = {
  id: string
  title: string
  instruction: string
  rule: ScheduleRule
  createdAt: number
  nextAt: number | null
  cancelledAt?: number
  sample?: boolean
  runs: TaskRun[]
}

export const taskStatus = (task: ScheduledTask) => task.cancelledAt != null
  ? '已取消' : task.nextAt == null ? '已完成' : '进行中'

const DAY = 86400000
const RUN_LIMIT = 20

// Each occurrence uses its own reporting date. This adapter has no network or business-write capability.
function simulateRun(task: ScheduledTask, at: number): TaskRun {
  const day = Math.floor((at + 8 * 3600000) / DAY)
  const text = task.instruction
  const date = formatScheduleTime(at - (/昨日|昨天|前一天/.test(text) ? DAY : 0)).slice(0, 10)
  if (/提醒/.test(text)) return { at, output: text.replace(/^提醒我?/, '提醒 · ') }
  if (/订单|销售|成交/.test(text)) {
    const orders = 120 + day % 87
    return { at, output: `${date} · 成交 ${orders} 单，成交金额 ${(orders * (1200 + day % 600) / 10000).toFixed(2)} 万元。` }
  }
  if (/线索/.test(text)) return { at, output: `${date} · 新增线索 ${35 + day % 21} 条，其中 ${day % 7 + 2} 条待跟进。` }
  return { at, output: `${date} · 已模拟执行「${text}」。此演示仅记录任务内容和触发时间。` }
}

export function createTask(id: string, instruction: string, rule: ScheduleRule, now: number): ScheduledTask {
  const title = instruction.replace(/^(?:请|帮我|给我|为我|自动|定时|准时|生成|整理|制作|输出|推送|发送|一份|一个)+/, '').trim() || instruction
  return { id, title, instruction, rule, createdAt: now, nextAt: nextOccurrence(rule, now), runs: [] }
}

export function advanceTasks(tasks: ScheduledTask[], now: number) {
  let changed = false
  for (const task of tasks) {
    if (task.cancelledAt != null || task.nextAt == null || task.nextAt > now) continue
    // Bound catch-up after a long absence while retaining the latest 20 occurrences.
    const longestGap = task.rule.kind === 'monthly' ? 62 : task.rule.kind === 'weekly' ? 7 : 3
    if (task.rule.kind !== 'once' && task.nextAt < now - RUN_LIMIT * longestGap * DAY) {
      task.nextAt = nextOccurrence(task.rule, now - RUN_LIMIT * longestGap * DAY)
    }
    while (task.nextAt != null && task.nextAt <= now) {
      const due = task.nextAt
      task.runs.unshift(simulateRun(task, due))
      task.nextAt = nextOccurrence(task.rule, due)
      if (task.nextAt != null && task.nextAt <= due) throw new Error('无效的执行周期')
    }
    task.runs = task.runs.slice(0, RUN_LIMIT)
    changed = true
  }
  return changed
}

export function sampleTasks(now: number) {
  const tasks = [
    createTask('T001', '汇总昨日订单，生成订单日报', { kind: 'daily', hour: 9, minute: 0 }, now - 3 * DAY),
    createTask('T002', '提醒我跟进重点客户', { kind: 'weekdays', hour: 14, minute: 30 }, now - 4 * DAY),
    createTask('T003', '汇总新增线索', { kind: 'weekly', weekday: 1, hour: 10, minute: 0 }, now - 15 * DAY),
    createTask('T004', '提醒我核对活动排期', { kind: 'once', at: now - DAY }, now - 2 * DAY)
  ]
  tasks[0].title = '订单日报'
  tasks[1].title = '重点客户跟进提醒'
  tasks[2].title = '新增线索汇总'
  tasks[3].title = '活动排期核对提醒'
  tasks.forEach(task => { task.sample = true })
  advanceTasks(tasks, now)
  return tasks
}

function validRule(rule: ScheduleRule) {
  if (!rule) return false
  if (rule.kind === 'once') return Number.isFinite(rule.at)
  const inRange = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max
  return inRange(rule.hour, 23) && inRange(rule.minute, 59) && (
    rule.kind === 'daily' || rule.kind === 'weekdays' ||
    (rule.kind === 'weekly' && inRange(rule.weekday, 6)) ||
    (rule.kind === 'monthly' && inRange(rule.day - 1, 30))
  )
}

export function readTasks(raw: string | null, now: number): ScheduledTask[] {
  if (raw == null) return sampleTasks(now)
  const tasks: ScheduledTask[] = JSON.parse(raw)
  if (!Array.isArray(tasks) || !tasks.every(t => t && /^T\d+$/.test(t.id)
    && typeof t.instruction === 'string' && typeof t.title === 'string' && validRule(t.rule)
    && Number.isFinite(t.createdAt) && (t.nextAt === null || Number.isFinite(t.nextAt))
    && (t.cancelledAt == null || (Number.isFinite(t.cancelledAt) && t.nextAt === null))
    && Array.isArray(t.runs) && t.runs.every(r => Number.isFinite(r.at) && typeof r.output === 'string'))
    || new Set(tasks.map(t => t.id)).size !== tasks.length) throw new Error('定时任务数据无法读取')
  return tasks
}
