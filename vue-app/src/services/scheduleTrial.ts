import { formatScheduleTime } from './scheduleClock'

export interface ScheduleTrial {
  at: number
  output: string
  data: string
  skills: string[]
  period: string
  dates: string
}

const dayMs = 86400000
const dateLabel = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10)

function reportingPeriod(text: string, at: number) {
  const today = Math.floor((at + 8 * 3600000) / dayMs)
  const monday = today - (today + 3) % 7
  const date = new Date(today * dayMs)
  const month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / dayMs
  const lastMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1) / dayMs
  if (/昨日|昨天|前一天/.test(text)) return { period: '昨日', from: today - 1, to: today - 1 }
  if (/今日|今天|当天/.test(text)) return { period: '当日', from: today, to: today }
  if (/本周/.test(text)) return { period: '本周至今', from: monday, to: today }
  if (/本月/.test(text)) return { period: '本月至今', from: month, to: today }
  if (/上周|上一周/.test(text)) return { period: '上周', from: monday - 7, to: monday - 1 }
  if (/上月|上个月/.test(text)) return { period: '上月', from: lastMonth, to: month - 1 }
  const days = text.match(/(?:近|过去)\s*(\d{1,3})\s*天/)?.[1]
  if (days && Number(days)) return { period: '近' + days + '天（含当日）', from: today - Number(days) + 1, to: today }
  if (/周报/.test(text)) return { period: '上周', from: monday - 7, to: monday - 1 }
  if (/月报/.test(text)) return { period: '上月', from: lastMonth, to: month - 1 }
  return { period: '当日', from: today, to: today }
}

// Trial and scheduled runs share the same local, read-only adapters. Record only the adapters that ran.
export function runScheduleTrial(text: string, at: number): ScheduleTrial {
  const skills: string[] = []
  const data: string[] = []
  const output: string[] = []
  const reminder = /提醒/.test(text)
  const orders = !reminder && /订单|销售|成交/.test(text)
  const leads = !reminder && /线索/.test(text)
  const inventory = !reminder && /库存|存货|缺货/.test(text)
  if (!orders && !leads && !inventory) {
    return {
      at, dates: '', period: '', data: '仅本次任务文本，不读取业务数据',
      skills: [reminder ? '工作台提醒预览' : '任务文本预览'],
      output: reminder ? '提醒 · ' + text.replace(/^提醒我?/, '') : '任务预览 · ' + text + '（仅记录执行内容和时间）'
    }
  }

  const { period, from, to } = reportingPeriod(text, at)
  const dates = dateLabel(from) + (from === to ? '' : ' 至 ' + dateLabel(to))
  if (orders) {
    let total = 0, amount = 0
    for (let day = from; day <= to; day++) {
      const count = 120 + day % 87
      total += count
      amount += count * (1200 + day % 600)
    }
    data.push('演示订单（成交单量、成交金额）')
    skills.push('订单报表数据查询及导出（仅查询）')
    output.push('成交 ' + total + ' 单，成交金额 ' + (amount / 10000).toFixed(2) + ' 万元')
  }
  if (leads) {
    let total = 0, pending = 0
    for (let day = from; day <= to; day++) {
      total += 35 + day % 21
      pending += 7 + day % 5
    }
    data.push('演示线索（新增量、待跟进量）')
    skills.push('线索看板查询')
    output.push('新增线索 ' + total + ' 条，待跟进 ' + pending + ' 条')
  }
  if (inventory) {
    // Stock is a snapshot, never a sum of successive days' balances.
    const quantities = Array.from({ length: 120 }, (_, index) => Math.max(0, (to * 7 + index * 37) % 157 - 9))
    const available = quantities.reduce((total, quantity) => total + quantity, 0)
    const low = quantities.filter(quantity => quantity > 0 && quantity <= 10).length
    const empty = quantities.filter(quantity => quantity === 0).length
    data.push('演示商品库存（120 个 SKU，期末可售量、低库存 1–10 件、缺货 0 件）')
    skills.push('商品库存查询（只读）')
    output.push('库存快照 · 可售 ' + available + ' 件，低库存 ' + low + ' 个 SKU，缺货 ' + empty + ' 个 SKU')
  }
  return { at, data: data.join('、'), period, dates, skills, output: dates + ' · ' + output.join('，') + '。' }
}

export function trialScope(trial: ScheduleTrial) {
  return [trial.period, trial.dates, trial.data].filter(Boolean).join(' · ')
}

export function sameScope(approved: ScheduleTrial, next: ScheduleTrial) {
  return approved.data === next.data && approved.period === next.period
    && approved.skills.length === next.skills.length && approved.skills.every((skill, i) => skill === next.skills[i])
}

export function trialSummary(trial: ScheduleTrial) {
  return [
    '**试运行结果**　' + formatScheduleTime(trial.at) + ' · 本机模拟',
    trial.output,
    '**本次执行数据范围**',
    ...[trial.data, [trial.period, trial.dates].filter(Boolean).join(' · ')].filter(Boolean),
    '**本次执行调用的 Skill**',
    trial.skills.join('、') + '（模拟）'
  ]
}
