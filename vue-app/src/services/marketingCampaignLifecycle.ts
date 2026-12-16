import type { MarketingExpertPocTask as Task } from './marketingExpertPocTasks'
import { createCampaignPlan, validateCampaignPlan, type CampaignPlan } from './marketingCampaignPlan'

export const PILOT_READY_MS = 5600
export const campaignExample = '本财年认证且未购的学生寒促期间首单唤醒，采用发放乐享专享补贴券的方式，且需要配置领券活动的风控策略。'
export type CampaignAction = 'edit' | 'submit' | 'passOwner' | 'approve' | 'reject' | 'start' | 'expand' | 'end' | 'archive'
export type CampaignStatus = 'draft' | 'pending' | 'final' | 'rejected' | 'approved' | 'running' | 'observing' | 'review' | 'archived'

export type CampaignRecord = {
  number: string
  plan: CampaignPlan
  events: { time: string; version: string; label: string; snapshot?: CampaignPlan }[]
  rejection?: string
  expandedAt?: string
  endedAt?: string
  reviewNote?: string
}

export function createCampaignRecord(records: Task[]): CampaignRecord {
  const sequence = records.reduce((n, item) => Math.max(n, Number(item.campaign?.number.split('-').pop()) || 0), 0) + 1
  return { number: 'PLAN-20261221-' + String(sequence).padStart(3, '0'), plan: createCampaignPlan(), events: [] }
}

// Each decision is made against the last persisted version. Editing a rejected
// plan prepares a new version of the same task, with both reviews required again.
export function applyCampaignAction(
  task: Task, action: CampaignAction, payload?: CampaignPlan | string
): Task | null {
  const campaign = task.campaign
  if (!campaign) return null
  const time = new Date().toISOString()
  const version = task.planVersion
  const note = typeof payload === 'string' ? payload.trim() : ''
  const event = (status: CampaignStatus, label: string, data: Partial<CampaignRecord> = {}): Task => ({
    ...task, status, updatedAt: time,
    campaign: {
      ...campaign, ...data,
      events: [...campaign.events, { time, version, label, ...(action === 'submit' ? { snapshot: campaign.plan } : {}) }]
    }
  })
  switch (action) {
    case 'edit': {
      if (!['draft', 'rejected'].includes(task.status) || !payload || typeof payload === 'string') return null
      if (validateCampaignPlan(payload)) return null
      const plan = { ...payload }
      for (const key of Object.keys(plan) as (keyof CampaignPlan)[]) plan[key] = plan[key].trim()
      if ((Object.keys(campaign.plan) as (keyof CampaignPlan)[]).every(key => campaign.plan[key] === plan[key])) return null
      return {
        ...task, status: 'draft', title: plan.title, updatedAt: time, planVersion: 'V' + (Number(version.slice(1)) + 1),
        submittedAt: undefined, campaign: { ...campaign, rejection: undefined, plan }
      }
    }
    case 'submit':
      if (task.status !== 'draft' || validateCampaignPlan(campaign.plan)) return null
      return { ...event('pending', '提交审批，等待项目负责人初审'), submittedAt: time }
    case 'passOwner':
      return task.status === 'pending' ? event('final', '项目负责人张敏初审通过，等待营销负责人终审') : null
    case 'approve':
      if (task.status !== 'final') return null
      return { ...event('approved', '营销负责人李强终审通过，等待运营确认启动'), approvedAt: time }
    case 'reject': {
      if (!['pending', 'final'].includes(task.status) || !note || note.length > 300) return null
      const actor = task.status === 'pending' ? '项目负责人张敏' : '营销负责人李强'
      return event('rejected', actor + '驳回。' + note, { rejection: note })
    }
    case 'start':
      if (task.status !== 'approved' || !task.approvedAt) return null
      return { ...event('running', '运营确认启动，首批灰度 738 人'), startedAt: time }
    case 'expand':
      if (task.status !== 'running' || !task.startedAt || !(Date.now() - Date.parse(task.startedAt) >= PILOT_READY_MS)) return null
      return event('observing', '灰度校验达标，运营确认放量', { expandedAt: time })
    case 'end':
      return task.status === 'observing' ? event('review', '活动结束，等待确认复盘结论', { endedAt: time }) : null
    case 'archive':
      return task.status === 'review' && note ? event('archived', '运营确认复盘并归档', { reviewNote: note }) : null
  }
}
