const BU_MODES = Object.freeze({ all: 'bu_dist_all', active: 'bu_dist_active', passive: 'bu_dist_passive' })

export function mergeBuDistribution(records, mode) {
  const key = BU_MODES[mode]
  if (!key) throw new Error(`unknown BU mode: ${mode}`)
  const distribution = {}
  let readyRecords = 0
  let missingRecords = 0
  let eligibleCount = 0
  for (const record of records) {
    if (record?.bu_stats_status !== 'ready' || !record[key] || typeof record[key] !== 'object') {
      missingRecords += 1
      continue
    }
    readyRecords += 1
    eligibleCount += Number(record.bu_eligible_count || 0)
    for (const [bu, raw] of Object.entries(record[key])) {
      const count = Number(raw)
      if (!Number.isFinite(count) || count < 0) continue
      distribution[bu] = (distribution[bu] || 0) + count
    }
  }
  return { distribution, readyRecords, missingRecords, eligibleCount }
}

export function mergeBuDetails(records, mode) {
  const merged = {}
  for (const record of records) {
    for (const [bu, dimensions] of Object.entries(record?.bu_details?.[mode] || {})) {
      const target = merged[bu] ||= { category: {}, product: {}, query: {}, unidentified_product_query: {}, category_queries: {}, product_queries: {} }
      for (const dimension of Object.keys(target)) {
        for (const [name, count] of Object.entries(dimensions[dimension] || {})) {
          if (dimension.endsWith('_queries')) {
            const queryCounts = target[dimension][name] ||= {}
            for (const [query, frequency] of Object.entries(count || {})) queryCounts[query] = (queryCounts[query] || 0) + Number(frequency || 0)
          } else target[dimension][name] = (target[dimension][name] || 0) + Number(count || 0)
        }
      }
    }
  }
  return merged
}

export function mergeQueryExamples(records, field, name) {
  const counts = {}
  for (const record of records) {
    for (const [query, count] of Object.entries(record?.[field]?.[name] || {})) counts[query] = (counts[query] || 0) + Number(count || 0)
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([query, count]) => ({ query, count }))
}
