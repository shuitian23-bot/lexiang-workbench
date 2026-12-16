export type QuickDateRangeKey =
  | 'today'
  | 'yesterday'
  | 'thisWeek'
  | 'thisMonth'
  | 'thisYear'
  | 'last7Days'
  | 'last30Days'
  | 'last90Days'

export interface CalendarDay {
  date: string
  day: number
  inMonth: boolean
}

export interface CalendarMonth {
  year: number
  month: number
  label: string
  days: CalendarDay[]
}

export const QUICK_DATE_RANGE_OPTIONS: Array<{ key: QuickDateRangeKey; label: string }> = [
  { key: 'today', label: '今日' },
  { key: 'yesterday', label: '昨日' },
  { key: 'thisWeek', label: '本周' },
  { key: 'thisMonth', label: '本月' },
  { key: 'thisYear', label: '本年' },
  { key: 'last7Days', label: '过去 7 天' },
  { key: 'last30Days', label: '过去 30 天' },
  { key: 'last90Days', label: '过去 90 天' }
]

const DAY_MS = 24 * 60 * 60 * 1000

function parseIsoDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function formatIsoDate(value: Date) {
  return [
    value.getUTCFullYear(),
    String(value.getUTCMonth() + 1).padStart(2, '0'),
    String(value.getUTCDate()).padStart(2, '0')
  ].join('-')
}

function shiftDays(value: Date, amount: number) {
  return new Date(value.getTime() + amount * DAY_MS)
}

export function normalizeDateRange(start: string, end: string): [string, string] {
  return start <= end ? [start, end] : [end, start]
}

export function resolveQuickDateRange(shortcut: QuickDateRangeKey, todayIso: string): [string, string] {
  const today = parseIsoDate(todayIso)
  let start = today
  let end = today

  if (shortcut === 'yesterday') start = end = shiftDays(today, -1)
  if (shortcut === 'thisWeek') {
    const weekday = (today.getUTCDay() + 6) % 7
    start = shiftDays(today, -weekday)
    end = shiftDays(start, 6)
  }
  if (shortcut === 'thisMonth') {
    start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
    end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0))
  }
  if (shortcut === 'thisYear') {
    start = new Date(Date.UTC(today.getUTCFullYear(), 0, 1))
    end = new Date(Date.UTC(today.getUTCFullYear(), 11, 31))
  }
  if (shortcut === 'last7Days') start = shiftDays(today, -6)
  if (shortcut === 'last30Days') start = shiftDays(today, -29)
  if (shortcut === 'last90Days') start = shiftDays(today, -89)

  return [formatIsoDate(start), formatIsoDate(end)]
}

export function buildCalendarMonth(year: number, month: number): CalendarMonth {
  const first = new Date(Date.UTC(year, month, 1))
  const mondayOffset = (first.getUTCDay() + 6) % 7
  const gridStart = shiftDays(first, -mondayOffset)
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = shiftDays(gridStart, index)
    return {
      date: formatIsoDate(date),
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === month
    }
  })

  return {
    year,
    month,
    label: `${year} 年 ${month + 1} 月`,
    days
  }
}

export function monthOffset(year: number, month: number, amount: number): [number, number] {
  const value = new Date(Date.UTC(year, month + amount, 1))
  return [value.getUTCFullYear(), value.getUTCMonth()]
}
