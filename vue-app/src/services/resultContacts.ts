import { allowPocSimulation, isPocSandbox, isPocWorkbench } from '@/config/runtimeMode'
import { pocLocalStorage } from '@/services/pocStorage'

export interface ResultContactTarget {
  resultKey: string
  sourceLabel: string
  messageId?: number
  skillNames?: string[]
  calledAt?: string
  query?: string
  response?: string
}

export const RESULT_CONTACT_CATEGORIES = {
  incorrect: '结果不准确',
  incomplete: '信息不完整',
  usage: '结果使用问题',
  suggestion: '改进建议',
  other: '其他'
} as const

export type ResultContactCategory = keyof typeof RESULT_CONTACT_CATEGORIES
export const RESULT_CONTACT_STATUSES = { pending: '待处理', processing: '处理中', resolved: '已解决' } as const
export const RESULT_CONTACT_PRIORITIES = { p00: 'P00', p0: 'P0', p1: 'P1', p2: 'P2', p3: 'P3' } as const
export type ResultContactStatus = keyof typeof RESULT_CONTACT_STATUSES
export type ResultContactPriority = keyof typeof RESULT_CONTACT_PRIORITIES | ''
type ResultContactPrioritySource = 'system' | 'manual' | null

export interface ResultContactFeedback {
  category: ResultContactCategory
  message: string
  expectedOutcome?: string
  query?: string
  response?: string
}

export interface ResultContactRecord {
  id: string
  isExample?: boolean
  createdAt: string
  sourceLabel: string
  senderName: string
  creatorNames: string[]
  adminNames: string[]
  skillNames: string[]
  calledAt: string | null
  callTimeSource: 'client' | 'result' | null
  category?: ResultContactCategory | null
  message: string
  expectedOutcome?: string | null
  status: ResultContactStatus
  rootCause: string
  priority: ResultContactPriority
  suggestedPriority: ResultContactPriority
  prioritySource: ResultContactPrioritySource
  resolution: string
  updatedAt: string | null
  canManage: boolean
  canEditPriority: boolean
}

export interface ResultContactDetail extends ResultContactRecord {
  query: string
  response: string
}

export interface ResultContactHandling {
  status: ResultContactStatus
  rootCause: string
  priority?: ResultContactPriority
  resolution: string
  expectedUpdatedAt: string | null
}

export interface ResultContactContext {
  skillNames: string[]
  calledAt: string | null
  reporterItCode: string
}

interface ResultContactRecipient {
  creatorNames: string[]
  adminNames?: string[]
  record: ResultContactRecord | null
  context?: ResultContactContext
}

export const RESULT_CONTACTS_UPDATED = 'workbench-result-contacts-updated'
export const RESULT_CONTACT_MESSAGE_LIMIT = 2000
export const RESULT_CONTACT_EXPECTED_OUTCOME_LIMIT = 1000
export const RESULT_CONTACT_QUERY_LIMIT = 4000
export const RESULT_CONTACT_RESPONSE_LIMIT = 10000
export const RESULT_CONTACT_ROOT_CAUSE_LIMIT = 300
export const RESULT_CONTACT_RESOLUTION_LIMIT = 2000
export const isDemoResultContacts = isPocWorkbench && allowPocSimulation

const endpoint = '/api/harness/result-contacts'
const demoRecordsKey = 'workbench-result-contacts:v1'
const demoSuggestedPriorities = {
  incorrect: 'p1', incomplete: 'p2', usage: 'p2', suggestion: 'p3', other: 'p2'
} as const satisfies Record<ResultContactCategory, ResultContactPriority>
export const DEMO_RESULT_CONTACT_IDENTITIES = {
  reporter: 'sunyf11',
  creator: 'wangxt8',
  administrators: ['zhangrui32', 'fuzh2']
} as const

const demoExampleDefaults = {
  isExample: true,
  senderName: DEMO_RESULT_CONTACT_IDENTITIES.reporter,
  adminNames: [...DEMO_RESULT_CONTACT_IDENTITIES.administrators],
  callTimeSource: 'client' as const,
  rootCause: '',
  resolution: '',
  updatedAt: null,
  canManage: true,
  canEditPriority: true,
  prioritySource: 'system' as const
}

type DemoContact = Omit<ResultContactDetail, 'suggestedPriority'> & { suggestedPriority?: ResultContactPriority }
const demoExamples: DemoContact[] = [
  {
    ...demoExampleDefaults,
    id: 'sample:quality-analysis',
    createdAt: '2026-12-02T02:30:12.000Z',
    sourceLabel: '质量分析查询',
    creatorNames: [DEMO_RESULT_CONTACT_IDENTITIES.creator],
    skillNames: ['质量分析查询'],
    calledAt: '2026-12-02T02:25:40.000Z',
    category: 'incomplete',
    message: '质量分析报告里缺少统计日期和订单统计范围。',
    expectedOutcome: '在报告开头列出统计日期和纳入计算的订单范围。',
    query: '请生成上周的质量分析报告，并说明统计范围。',
    response: '已生成质量分析报告，可展开查看。',
    status: 'processing',
    rootCause: '报告模板缺少统计口径字段。',
    priority: 'p2',
    resolution: '已确认需补充统计日期和订单范围，正在更新报告模板。',
    updatedAt: '2026-12-02T03:00:00.000Z'
  },
  {
    ...demoExampleDefaults,
    id: 'sample:operations-overview',
    createdAt: '2026-12-03T01:34:20.000Z',
    sourceLabel: '运营总览查询',
    creatorNames: ['aigy2'],
    skillNames: ['运营总览查询'],
    calledAt: '2026-12-03T01:32:11.000Z',
    category: 'incorrect',
    message: '周报将登录人数填进了互动活跃人数一栏。',
    expectedOutcome: '单独展示登录人数和发生互动的用户人数，注明各自的统计口径。',
    query: '查看上周的登录人数和互动活跃人数。',
    response: '上周登录人数和互动活跃人数均按登录用户统计。',
    status: 'pending',
    priority: 'p1'
  },
  {
    ...demoExampleDefaults,
    id: 'sample:skill-usage',
    createdAt: '2026-12-03T02:06:35.000Z',
    sourceLabel: 'Skill 使用统计',
    creatorNames: ['yuanjj13'],
    skillNames: ['Skill 使用统计'],
    calledAt: '2026-12-03T02:03:19.000Z',
    category: 'usage',
    message: '导出使用明细后，筛选的日期范围没有保留。',
    expectedOutcome: '导出文件按页面已选日期生成，并列出起止日期。',
    query: '导出上周各 Skill 的调用明细。',
    response: '使用明细已生成，可下载。',
    status: 'processing',
    rootCause: '导出请求遗漏了已选日期，使用了默认的统计区间。',
    priority: 'p2',
    resolution: '已复现，正在核对列表和导出使用的日期参数。',
    updatedAt: '2026-12-03T02:33:00.000Z'
  },
  {
    ...demoExampleDefaults,
    id: 'sample:employee-certification',
    createdAt: '2026-12-03T01:18:50.000Z',
    sourceLabel: '企业职场认证查询',
    creatorNames: ['zhangcj21'],
    skillNames: ['企业职场认证查询'],
    calledAt: '2026-12-03T01:15:04.000Z',
    category: 'suggestion',
    message: '查询到待审核状态时，希望同时给出查看进度的入口。',
    expectedOutcome: '在状态下方提供可点击的进度入口。',
    query: '在哪里看我的企业职场认证审核进度？',
    response: '你的企业职场认证目前待审核。',
    status: 'resolved',
    rootCause: '待审核状态的回复模板只有状态文本。',
    priority: 'p3',
    resolution: '待审核回复已补充「查看审核进度」入口，已复测。',
    updatedAt: '2026-12-03T02:10:00.000Z'
  },
  {
    ...demoExampleDefaults,
    id: 'sample:knowledge-search',
    createdAt: '2026-12-03T02:23:18.000Z',
    sourceLabel: '知识库检索',
    creatorNames: [DEMO_RESULT_CONTACT_IDENTITIES.creator],
    skillNames: ['知识库检索'],
    calledAt: '2026-12-03T02:22:01.000Z',
    category: 'other',
    message: '回答引用了帮助文档，但提供的链接已失效。',
    expectedOutcome: '给出当前可访问的帮助文档链接，或提示从哪里可以找到。',
    query: '在哪里查看工作台使用指南？',
    response: '请点击回答附带的《工作台使用指南》查看。',
    status: 'pending',
    priority: ''
  }
]

export function resultContactCategoryLabel(category?: ResultContactCategory | null) {
  return category && Object.prototype.hasOwnProperty.call(RESULT_CONTACT_CATEGORIES, category) ? RESULT_CONTACT_CATEGORIES[category] : '未分类'
}

export class ResultContactError extends Error {
  constructor(readonly status: number) {
    super('无法访问 Badcase 记录')
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  if (isPocSandbox) throw new ResultContactError(403)
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options })
  if (!response.ok) throw new ResultContactError(response.status)
  return await response.json() as T
}

function demoPriorityState(record: Partial<Pick<DemoContact, 'category' | 'priority' | 'suggestedPriority' | 'prioritySource'>>):
  Pick<ResultContactRecord, 'priority' | 'suggestedPriority' | 'prioritySource'> {
  const category = record.category
  const suggested = category && Object.prototype.hasOwnProperty.call(demoSuggestedPriorities, category)
    ? demoSuggestedPriorities[category] : ''
  const suggestedPriority = record.suggestedPriority ?? suggested
  const priority = record.priority || suggestedPriority
  const isManual = record.priority && (record.prioritySource !== 'system' || priority !== suggestedPriority)
  return { priority, suggestedPriority, prioritySource: priority ? (isManual ? 'manual' : 'system') : null }
}

function readDemoRecords(): ResultContactDetail[] {
  const records = JSON.parse(pocLocalStorage.getItem(demoRecordsKey) ?? '[]') as DemoContact[]
  const savedIds = new Set(records.map(record => record.id))
  records.push(...demoExamples.filter(example => !savedIds.has(example.id)))
  return records.map(record => ({
    ...record,
    senderName: record.senderName === '演示账号' ? DEMO_RESULT_CONTACT_IDENTITIES.reporter : record.senderName,
    creatorNames: record.creatorNames.map(name => name === '示例创建者' ? DEMO_RESULT_CONTACT_IDENTITIES.creator : name),
    adminNames: [...DEMO_RESULT_CONTACT_IDENTITIES.administrators],
    skillNames: [...(record.skillNames ?? [])],
    calledAt: record.calledAt ?? null,
    callTimeSource: record.callTimeSource ?? null,
    status: record.status ?? 'pending',
    rootCause: record.rootCause ?? '',
    ...demoPriorityState(record),
    resolution: record.resolution ?? '',
    updatedAt: record.updatedAt ?? null,
    canManage: true,
    canEditPriority: true,
    query: record.query ?? '',
    response: record.response ?? ''
  }))
}

function recordSummary({ query: _query, response: _response, ...record }: ResultContactDetail): ResultContactRecord {
  return record
}

function demoRecordId(target: ResultContactTarget) {
  return 'demo:' + target.resultKey
}

function cleanFeedback(feedback: ResultContactFeedback): ResultContactFeedback {
  const { category } = feedback
  const message = feedback.message.trim()
  const expectedOutcome = feedback.expectedOutcome?.trim()
  const query = feedback.query?.trim()
  const response = feedback.response?.trim()
  if (!Object.prototype.hasOwnProperty.call(RESULT_CONTACT_CATEGORIES, category)
    || !message || message.length > RESULT_CONTACT_MESSAGE_LIMIT
    || (expectedOutcome && expectedOutcome.length > RESULT_CONTACT_EXPECTED_OUTCOME_LIMIT)
    || (query && query.length > RESULT_CONTACT_QUERY_LIMIT)
    || (response && response.length > RESULT_CONTACT_RESPONSE_LIMIT)) {
    throw new ResultContactError(400)
  }
  return { category, message, expectedOutcome, query, response }
}

async function saveDemoRecord(target: ResultContactTarget, feedback: ResultContactFeedback) {
  function save() {
    const records = readDemoRecords()
    const id = demoRecordId(target)
    const saved = records.find(record => record.id === id)
    if (saved) return recordSummary(saved)
    const record: ResultContactDetail = {
      id, createdAt: new Date().toISOString(), sourceLabel: target.sourceLabel,
      senderName: DEMO_RESULT_CONTACT_IDENTITIES.reporter,
      creatorNames: [DEMO_RESULT_CONTACT_IDENTITIES.creator],
      adminNames: [...DEMO_RESULT_CONTACT_IDENTITIES.administrators],
      skillNames: target.skillNames ?? [],
      calledAt: target.calledAt ?? null,
      callTimeSource: target.calledAt ? 'client' : null,
      status: 'pending', rootCause: '', ...demoPriorityState(feedback), resolution: '', updatedAt: null,
      canManage: true, canEditPriority: true,
      ...feedback, query: feedback.query ?? '', response: feedback.response ?? ''
    }
    pocLocalStorage.setItem(demoRecordsKey, JSON.stringify([record, ...records]))
    return recordSummary(record)
  }

  return navigator.locks?.request ? navigator.locks.request(demoRecordsKey, async () => save()) : save()
}

export async function loadResultContactRecipient(target: ResultContactTarget, signal?: AbortSignal): Promise<ResultContactRecipient> {
  if (isDemoResultContacts) {
    signal?.throwIfAborted()
    const record = readDemoRecords().find(item => item.id === demoRecordId(target)) ?? null
    return {
      creatorNames: record?.creatorNames ?? [DEMO_RESULT_CONTACT_IDENTITIES.creator],
      record: record ? recordSummary(record) : null
    }
  }
  const params = new URLSearchParams({ resultKey: target.resultKey })
  if (target.messageId != null) params.set('messageId', String(target.messageId))
  return request<ResultContactRecipient>(endpoint + '/recipient?' + params, { signal })
}

export async function submitResultContact(target: ResultContactTarget, feedback: ResultContactFeedback, expectedCreatorNames: string[]) {
  const input = cleanFeedback(feedback)
  const { resultKey, messageId, sourceLabel, calledAt } = target
  const record = isDemoResultContacts
    ? await saveDemoRecord(target, input)
    : (await request<{ record: ResultContactRecord }>(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resultKey, messageId, sourceLabel, calledAt, ...input, expectedCreatorNames })
    })).record
  window.dispatchEvent(new CustomEvent<ResultContactRecord>(RESULT_CONTACTS_UPDATED, { detail: record }))
  return record
}

export async function loadResultContacts(signal?: AbortSignal): Promise<ResultContactRecord[]> {
  if (isDemoResultContacts) {
    signal?.throwIfAborted()
    return readDemoRecords().map(recordSummary)
  }
  const { records } = await request<{ records: ResultContactRecord[] }>(endpoint, { signal })
  return records
}

export async function getResultContact(id: string, signal?: AbortSignal): Promise<ResultContactDetail> {
  if (isDemoResultContacts) {
    signal?.throwIfAborted()
    const record = readDemoRecords().find(item => item.id === id)
    if (!record) throw new ResultContactError(404)
    return record
  }
  const { record } = await request<{ record: ResultContactDetail }>(endpoint + '/' + encodeURIComponent(id), { signal })
  return record
}

export async function updateResultContact(id: string, handling: ResultContactHandling): Promise<ResultContactRecord> {
  const input = { ...handling, rootCause: handling.rootCause.trim(), resolution: handling.resolution.trim() }
  if (!Object.prototype.hasOwnProperty.call(RESULT_CONTACT_STATUSES, input.status)
    || (input.priority && !Object.prototype.hasOwnProperty.call(RESULT_CONTACT_PRIORITIES, input.priority))
    || input.rootCause.length > RESULT_CONTACT_ROOT_CAUSE_LIMIT
    || input.resolution.length > RESULT_CONTACT_RESOLUTION_LIMIT) throw new ResultContactError(400)

  let record: ResultContactRecord
  if (isDemoResultContacts) {
    const save = () => {
      const records = readDemoRecords()
      const index = records.findIndex(item => item.id === id)
      const existing = records[index]
      if (!existing) throw new ResultContactError(404)
      if (existing.updatedAt !== input.expectedUpdatedAt) throw new ResultContactError(409)
      const updated: ResultContactDetail = {
        ...existing, status: input.status, rootCause: input.rootCause, resolution: input.resolution,
        updatedAt: new Date(Math.max(Date.now(), existing.updatedAt ? Date.parse(existing.updatedAt) + 1 : 0)).toISOString()
      }
      if (input.priority === '') {
        updated.priority = existing.suggestedPriority
        updated.prioritySource = existing.suggestedPriority ? 'system' : null
      } else if (input.priority !== undefined && input.priority !== existing.priority) {
        updated.priority = input.priority
        updated.prioritySource = 'manual'
      }
      records[index] = updated
      pocLocalStorage.setItem(demoRecordsKey, JSON.stringify(records))
      return recordSummary(updated)
    }
    record = navigator.locks?.request ? await navigator.locks.request(demoRecordsKey, async () => save()) : save()
  } else {
    ({ record } = await request<{ record: ResultContactRecord }>(endpoint + '/' + encodeURIComponent(id), {
      method: 'PATCH',
      signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    }))
  }
  window.dispatchEvent(new CustomEvent<ResultContactRecord>(RESULT_CONTACTS_UPDATED, { detail: record }))
  return record
}
