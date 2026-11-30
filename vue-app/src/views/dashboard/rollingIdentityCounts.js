export function rollingDistinctCount(records, index, kind) {
  if (!records.length) return null
  if (records.length === 1) {
    const value = records[0][kind === 'users' ? 'total_users' : 'total_sessions']
    return Number.isFinite(value) ? value : null
  }
  const dates = index?.dates || []
  const positions = records.map(record => dates.indexOf(record.date))
  if (positions.some(position => position < 0)) return null
  const first = Math.min(...positions)
  const last = Math.max(...positions)
  if (last - first + 1 !== records.length) return null
  const count = index?.[kind]?.[first]?.[last]
  return Number.isFinite(count) ? count : null
}
