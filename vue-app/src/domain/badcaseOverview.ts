import type { ResultContactPriority, ResultContactRecord } from '@/services/resultContacts'

export const BADCASE_PRIORITY_ORDER = ['p00', 'p0', 'p1', 'p2', 'p3', ''] as const satisfies readonly ResultContactPriority[]

export const BADCASE_URGENCY = {
  p00: { label: 'P00 最高紧急', tone: 'danger' },
  p0: { label: 'P0 紧急', tone: 'danger' },
  p1: { label: 'P1 高', tone: 'warning' },
  p2: { label: 'P2 中', tone: 'info' },
  p3: { label: 'P3 低', tone: 'neutral' },
  '': { label: '未定级', tone: 'neutral' }
} as const satisfies Record<ResultContactPriority, { label: string, tone: 'danger' | 'warning' | 'info' | 'neutral' }>

type Status = ResultContactRecord['status']
type OverviewRecord = Pick<ResultContactRecord, 'id'> & {
  status?: Status | null
  priority?: ResultContactPriority | null
  creatorNames?: readonly string[] | null
}
type StatusCounts = { total: number, pending: number, processing: number, resolved: number }
type PmGroup = { id: string, name: string }
type PmCounts = PmGroup & StatusCounts & { urgentOpen: number, highestOpenPriority: ResultContactPriority | null }

function normalizePriority(priority: unknown): ResultContactPriority {
  return typeof priority === 'string' && Object.prototype.hasOwnProperty.call(BADCASE_URGENCY, priority)
    ? priority as ResultContactPriority
    : ''
}

export function getBadcaseUrgency(priority: unknown) {
  return BADCASE_URGENCY[normalizePriority(priority)]
}

export function getBadcasePmGroups(creatorNames?: readonly string[] | null): PmGroup[] {
  const groups = new Map<string, PmGroup>()
  for (const creatorName of creatorNames ?? []) {
    if (typeof creatorName !== 'string') continue
    const name = creatorName.trim()
    if (!name) continue
    const id = `pm:${name.toLowerCase()}`
    if (!groups.has(id)) groups.set(id, { id, name })
  }
  return groups.size ? [...groups.values()] : [{ id: 'unassigned', name: '未匹配创建者' }]
}

function emptyCounts(): StatusCounts {
  return { total: 0, pending: 0, processing: 0, resolved: 0 }
}

function countStatus(counts: StatusCounts, status: Status) {
  counts.total++
  counts[status]++
}

function openPriorityRank(priority: ResultContactPriority | null) {
  return priority === null ? BADCASE_PRIORITY_ORDER.length : BADCASE_PRIORITY_ORDER.indexOf(priority)
}

export function summarizeBadcases(records: readonly OverviewRecord[]) {
  const totals = emptyCounts()
  const priorityCounts = new Map(BADCASE_PRIORITY_ORDER.map(priority => [priority, { priority, ...emptyCounts() }]))
  const pmCounts = new Map<string, PmCounts>()
  const seen = new Set<string>()
  let urgentOpen = 0

  for (const record of records) {
    if (seen.has(record.id)) continue
    seen.add(record.id)

    const status = record.status === 'resolved' || record.status === 'processing' ? record.status : 'pending'
    const priority = normalizePriority(record.priority)
    const open = status !== 'resolved'
    const urgent = open && (priority === 'p00' || priority === 'p0' || priority === 'p1')

    countStatus(totals, status)
    countStatus(priorityCounts.get(priority)!, status)
    if (urgent) urgentOpen++

    for (const group of getBadcasePmGroups(record.creatorNames)) {
      const pm = pmCounts.get(group.id) ?? { ...group, ...emptyCounts(), urgentOpen: 0, highestOpenPriority: null }
      countStatus(pm, status)
      if (urgent) pm.urgentOpen++
      if (open && openPriorityRank(priority) < openPriorityRank(pm.highestOpenPriority)) {
        pm.highestOpenPriority = priority
      }
      pmCounts.set(group.id, pm)
    }
  }

  const pmRows = [...pmCounts.values()]
    .sort((first, second) => openPriorityRank(first.highestOpenPriority) - openPriorityRank(second.highestOpenPriority)
      || second.pending - first.pending
      || second.processing - first.processing
      || first.name.localeCompare(second.name, 'zh-CN'))
    .map(row => ({ ...row, resolutionRate: row.resolved / row.total }))
  const priorities = [...priorityCounts.values()].map(row => ({ ...row, open: row.pending + row.processing }))

  return {
    ...totals,
    resolutionRate: totals.total ? totals.resolved / totals.total : null,
    urgentOpen,
    priorities,
    pmRows
  }
}
