/**
 * @typedef {{ id: string, name: string, creator?: string, calls: number|null, successRate: number|null }} UsageRankingRow
 */

const RANK_LIMIT = 10

/**
 * Rank only Skills with actual calls in the supplied scope.
 * @template {UsageRankingRow} T
 * @param {ReadonlyArray<T>} [rows]
 * @returns {{ calls: T[], successRate: T[] }}
 */
export function getUsageRankings(rows = []) {
  const active = rows.filter(row => typeof row.calls === 'number' && Number.isFinite(row.calls) && row.calls > 0)
  /** @param {T} a @param {T} b */
  const byCalls = (a, b) => (b.calls ?? 0) - (a.calls ?? 0) || a.id.localeCompare(b.id)
  const calls = active.slice().sort(byCalls).slice(0, RANK_LIMIT)
  /** @param {T} a @param {T} b */
  const bySuccessRate = (a, b) => (a.successRate ?? 0) - (b.successRate ?? 0)
    || (a.calls ?? 0) - (b.calls ?? 0)
    || a.id.localeCompare(b.id)
  const successRate = active.filter(row => typeof row.successRate === 'number'
    && Number.isFinite(row.successRate) && row.successRate >= 0 && row.successRate <= 1)
    .sort(bySuccessRate).slice(0, RANK_LIMIT)
  return { calls, successRate }
}
