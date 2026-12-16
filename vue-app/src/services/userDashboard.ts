export type UserDashboardPeriod = 'day' | 'week' | 'month' | 'quarter' | 'year'

export type UserDashboardRange = {
  startDate: string
  endDate: string
}

export type UserDashboardTrendPoint = {
  date: string
  totalMembers: number
  diamondMembers: number
  silverMembers: number
  goldMembers: number
}

export type UserDashboardDistributionItem = {
  name: string
  value: number
}

export type UserDashboardData = {
  overview: {
    enterpriseMembers: number
    newMembersYesterday: number
    upgradedDiamondYesterday: number
    orderingUsersYesterday: number
  }
  trend: UserDashboardTrendPoint[]
  levelDistribution: UserDashboardDistributionItem[]
  scoreDistribution: UserDashboardDistributionItem[]
}

export const USER_SCORE_BANDS = ['0-20分', '21-40分', '41-60分', '61-80分', '81-100分'] as const
export const USER_SCORE_COLORS = ['#EAF3FF', '#CFE3F8', '#9FC4EA', '#6EA2D7', '#3F78C5'] as const

export const USER_DASHBOARD_PERIODS: Array<{ value: UserDashboardPeriod; label: string }> = [
  { value: 'day', label: '今日' },
  { value: 'week', label: '近一周' },
  { value: 'month', label: '本月' },
  { value: 'quarter', label: '本季度' },
  { value: 'year', label: '本年' }
]

function formatDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function startOfDay(value: string) {
  return new Date(`${value}T00:00:00`)
}

function isValidDateValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = startOfDay(value)
  return !Number.isNaN(date.getTime()) && formatDate(date) === value
}

export function resolveUserDashboardPeriodRange(period: UserDashboardPeriod, now = new Date()): UserDashboardRange {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const start = new Date(end)
  if (period === 'week') {
    start.setDate(end.getDate() - 6)
  } else if (period === 'month') {
    start.setDate(1)
  } else if (period === 'quarter') {
    start.setMonth(Math.floor(end.getMonth() / 3) * 3, 1)
  } else if (period === 'year') {
    start.setMonth(0, 1)
  }
  return { startDate: formatDate(start), endDate: formatDate(end) }
}

export function createDefaultUserDashboardRange(now = new Date()) {
  return resolveUserDashboardPeriodRange('week', now)
}

function buildTrend(startDate: string, endDate: string): UserDashboardTrendPoint[] {
  const start = startOfDay(startDate)
  const end = startOfDay(endDate)
  const dayCount = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1)
  const step = Math.max(1, Math.ceil(dayCount / 10))
  const dates: Date[] = []
  for (let offset = 0; offset < dayCount; offset += step) {
    dates.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset))
  }
  if (formatDate(dates[dates.length - 1] || start) !== endDate) dates.push(end)

  return dates.map((date, index) => {
    const wave = Math.round(Math.sin(index * 1.35) * 24)
    const totalMembers = 96 + index * 15 + wave
    return {
      date: formatDate(date),
      totalMembers,
      diamondMembers: Math.max(12, Math.round(totalMembers * 0.34 + index * 2)),
      silverMembers: Math.max(18, Math.round(totalMembers * 0.42 - wave / 3)),
      goldMembers: Math.max(10, Math.round(totalMembers * 0.24 + wave / 5))
    }
  })
}

export function queryUserDashboard(range: UserDashboardRange): { error: string; data: UserDashboardData | null } {
  if (!range.startDate || !range.endDate) return { error: '请选择完整的开始和结束日期。', data: null }
  if (!isValidDateValue(range.startDate) || !isValidDateValue(range.endDate)) return { error: '请选择有效的开始和结束日期。', data: null }
  if (range.startDate > range.endDate) return { error: '开始日期不能晚于结束日期。', data: null }
  const trend = buildTrend(range.startDate, range.endDate)
  const scale = Math.max(1, trend.length / 5)
  const scoreValues = [420, 1840, 3280, 4120, 2790].map(value => Math.round(value * scale))
  return {
    error: '',
    data: {
      overview: {
        enterpriseMembers: 10_020_312,
        newMembersYesterday: 2_312,
        upgradedDiamondYesterday: 312,
        orderingUsersYesterday: 3_120
      },
      trend,
      levelDistribution: [
        { name: '钻石会员', value: 10_023 },
        { name: '白银会员', value: 15_023 },
        { name: '黄金会员', value: 1_552 }
      ],
      scoreDistribution: USER_SCORE_BANDS.map((name, index) => ({ name, value: scoreValues[index] }))
    }
  }
}
