import { USER_PROFILES, type ProfileBehavior, type UserProfile } from './userProfiles'

export interface ProfileOverview {
  customerScore: number
  leadScore: number
  orderAmount: number
  enterpriseTier: string
}

export interface CompanyDetail {
  companyName: string
  taxNumber: string
  enterpriseLevel: string
  purchasingPower: string
  industry: string
  insuredEmployees: string
  region: string
  registeredCapital: string
  enterpriseType: string
}

export interface AccountDetail {
  lenovoId: string
  account: string
  registeredAt: string
  channel: string
  memberGroup: string
  memberLevel: string
  upgradedAt: string
  boundStatus: string
}

export interface CommerceSummary {
  orders: { total: number; amount: number }
  points: { earned: number; spent: number; balance: number }
  coupons: { unused: number; used: number }
}

export interface OutboundCallRecord extends Record<string, unknown> {
  salesItcode: string
  calledAt: string
  connectionStatus: '已接通' | '未接通'
}

export interface LeadRecord extends Record<string, unknown> {
  oneId: string
  leadId: string
  leadStatus: string
  isOwner: string
  leadQuality: string
  createdAt: string
}

export interface OpportunityRecord extends Record<string, unknown> {
  opportunityId: string
  stage: string
  isOwner: string
  totalAmountWan: number
  ca: number
  expectedOrderAt: string
  createdAt: string
}

export interface ScoreLog extends Record<string, unknown> {
  id: string
  ruleName: string
  changeType: '加分' | '减分'
  scoreValue: number
  scoreType: string
  before: number
  after: number
  reason: string
  operator: string
  createdAt: string
}

export interface UserProfileDetail {
  profile: UserProfile
  overview: ProfileOverview
  company: CompanyDetail
  account: AccountDetail
  commerce: CommerceSummary
  records: {
    outboundCalls: OutboundCallRecord[]
    leads: LeadRecord[]
    opportunities: OpportunityRecord[]
  }
  behaviorSummary: {
    topVisits: string[]
    lastLoginAt: string
    lastConsultedAt: string
    consultationQueue: string
    allocationRecord: string
  }
  consumptionSummary: {
    lastPurchaseAt: string
    annualFrequency: string
    annualAmount: string
    customerTier: string
  }
  activitySummary: {
    visits7Days: number
    visits30Days: number
    averageNextDayDuration: string
  }
  behaviors: ProfileBehavior[]
  scoreLogs: ScoreLog[]
}

const tierByScore = (score: number) => score >= 90 ? '重要价值客户' : score >= 80 ? '重点成长客户' : score >= 65 ? '潜力客户' : '一般客户'
const levelByScore = (score: number) => score >= 90 ? 'B4' : score >= 80 ? 'B3' : score >= 65 ? 'B2' : 'B1'
const powerByAmount = (amount: number) => amount >= 1_000_000 ? '强' : amount >= 300_000 ? '中' : '一般'
const TOP_VISITED_PRODUCT_CODES = ['1056602', '1056601', '1056598', '1056585', '1056590'] as const

function buildDetail(profile: UserProfile, index: number): UserProfileDetail {
  const orderTotal = Math.max(1, Math.round(profile.purchaseAmount / 82_000))
  const earnedPoints = Math.max(100, Math.round(profile.purchaseAmount / 120))
  const spentPoints = index % 3 === 0 ? 0 : Math.round(earnedPoints * 0.28)
  const leadScore = Math.max(0, profile.score - 7 + (index % 4))
  const behavior = profile.behaviors[0]
  const recordDate = behavior?.date || profile.lastVisitedAt.slice(0, 10)
  const expectedOrderDate = new Date(`${recordDate}T00:00:00Z`)
  expectedOrderDate.setUTCDate(expectedOrderDate.getUTCDate() + 45)

  return {
    profile,
    overview: {
      customerScore: profile.score,
      leadScore,
      orderAmount: profile.purchaseAmount,
      enterpriseTier: tierByScore(profile.score)
    },
    company: {
      companyName: profile.company,
      taxNumber: `DEMO-TAX-${String(index + 1).padStart(4, '0')}`,
      enterpriseLevel: levelByScore(profile.score),
      purchasingPower: powerByAmount(profile.purchaseAmount),
      industry: profile.industry,
      insuredEmployees: profile.memberGroup === '个人会员组' ? '0人' : `${18 + index * 13}人`,
      region: profile.region,
      registeredCapital: profile.memberGroup === '个人会员组' ? '—' : `${100 + index * 80}万元`,
      enterpriseType: profile.memberGroup === '个人会员组' ? '个人客户' : '有限责任公司'
    },
    account: {
      lenovoId: profile.lenovoId,
      account: profile.account,
      registeredAt: profile.registeredAt,
      channel: profile.channel,
      memberGroup: profile.memberGroup,
      memberLevel: profile.memberLevel,
      upgradedAt: profile.upgradedAt,
      boundStatus: profile.boundStatus
    },
    commerce: {
      orders: { total: orderTotal, amount: profile.purchaseAmount },
      points: { earned: earnedPoints, spent: spentPoints, balance: earnedPoints - spentPoints },
      coupons: { unused: 3 + index * 2, used: index % 4 }
    },
    records: {
      outboundCalls: [{ salesItcode: `itcode${index + 1}`, calledAt: `${recordDate} 10:20`, connectionStatus: profile.outbound === '已外呼' ? '已接通' : '未接通' }],
      leads: [{
        oneId: `OID${String(index + 1).padStart(10, '0')}`,
        leadId: `XS${recordDate.replace(/-/g, '')}${String(index + 1).padStart(2, '0')}`,
        leadStatus: profile.score >= 80 ? '跟进中' : '待跟进',
        isOwner: `itcode${index + 1}`,
        leadQuality: '有效-暂无商机可经营',
        createdAt: `${recordDate} 11:05`
      }],
      opportunities: [{
        opportunityId: `SJ${recordDate.replace(/-/g, '')}${String(index + 1).padStart(4, '0')}`,
        stage: '投标报价中',
        isOwner: `itcode${index + 1}`,
        totalAmountWan: Number((profile.purchaseAmount / 10_000).toFixed(2)),
        ca: 10 + index,
        expectedOrderAt: expectedOrderDate.toISOString().slice(0, 10),
        createdAt: `${recordDate} 14:30`
      }]
    },
    behaviorSummary: {
      topVisits: [...TOP_VISITED_PRODUCT_CODES],
      lastLoginAt: profile.lastVisitedAt,
      lastConsultedAt: `${recordDate} 15:18`,
      consultationQueue: `企业客户工作站（${30120 + index}）`,
      allocationRecord: `${recordDate}，${profile.industry}行业队列，${profile.salesOwner === '—' ? '待分配' : profile.salesOwner}`
    },
    consumptionSummary: {
      lastPurchaseAt: profile.purchaseAmount >= 100_000 ? recordDate : '一年以上',
      annualFrequency: orderTotal >= 12 ? '高' : orderTotal >= 4 ? '中' : '低',
      annualAmount: profile.purchaseAmount ? `¥${profile.purchaseAmount.toLocaleString('zh-CN')}` : '无',
      customerTier: tierByScore(profile.score)
    },
    activitySummary: {
      visits7Days: behavior?.count || 0,
      visits30Days: (behavior?.count || 0) * (2 + index % 3),
      averageNextDayDuration: (behavior?.count || 0) >= 4 ? '5–10分钟' : (behavior?.count || 0) >= 2 ? '1–5分钟' : '小于1分钟'
    },
    behaviors: profile.behaviors,
    scoreLogs: [
      { id: `SCORE-${profile.lenovoId}-1`, ruleName: '用户行为分', changeType: '加分', scoreValue: 5, scoreType: '客户评分', before: Math.max(0, profile.score - 5), after: profile.score, reason: '近期访问与采购行为触发评分更新', operator: '系统', createdAt: `${recordDate} 16:00` },
      { id: `SCORE-${profile.lenovoId}-2`, ruleName: '用户属性分', changeType: '加分', scoreValue: 3, scoreType: '线索评分', before: Math.max(0, leadScore - 3), after: leadScore, reason: '企业属性与跟进结果更新', operator: profile.salesOwner === '—' ? '系统' : profile.salesOwner, createdAt: `${recordDate} 16:20` }
    ]
  }
}

const USER_PROFILE_DETAIL_MAP = new Map(USER_PROFILES.map((profile, index) => [profile.lenovoId, buildDetail(profile, index)]))

export function getUserProfileDetail(lenovoId: string): UserProfileDetail | null {
  return USER_PROFILE_DETAIL_MAP.get(String(lenovoId || '')) || null
}

export interface ManualScoreInput {
  lenovoId: string
  direction: 'add' | 'subtract'
  value: number
  remark: string
}

export type ManualScoreResult = { ok: false; message: string } | { ok: true; score: number }

export function applyManualScore(input: ManualScoreInput): ManualScoreResult {
  const detail = getUserProfileDetail(input.lenovoId)
  if (!detail) return { ok: false, message: '未找到用户档案。' }
  const value = Number(input.value)
  if (!Number.isFinite(value) || value <= 0) return { ok: false, message: '请输入大于 0 的分数。' }
  if (!input.remark.trim()) return { ok: false, message: '请输入备注。' }

  const before = detail.overview.customerScore
  const after = input.direction === 'add' ? before + value : Math.max(0, before - value)
  const scoreValue = Math.abs(after - before)
  detail.overview.customerScore = after
  detail.profile.score = after
  detail.scoreLogs.unshift({
    id: `SCORE-${detail.profile.lenovoId}-${Date.now()}`,
    ruleName: '人工打分',
    changeType: input.direction === 'add' ? '加分' : '减分',
    scoreValue,
    scoreType: '客户评分',
    before,
    after,
    reason: input.remark.trim(),
    operator: '当前用户',
    createdAt: new Date().toLocaleString('zh-CN', { hour12: false })
  })
  return { ok: true, score: after }
}
