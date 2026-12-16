// The dashboard keeps the historic pmf_source distribution intact. Preview data is
// used only where the selected records do not contain the required split.
const SOURCE_WEIGHTS = Object.freeze({ 'shop.': 0.70, 'b.': 0.19, 'biz.': 0.075, 'tk.': 0.025, '会员中心': 0.006, '联想APP': 0.004 })
const MEDIUM_WEIGHTS = Object.freeze({ PC: 0.95, APP: 0.025, '微信小程序': 0.012, WAP: 0.01, '外部来源': 0.002, '微信': 0.001 })

function allocate(total, weights) {
  const entries = Object.entries(weights)
  let remaining = total
  return Object.fromEntries(entries.map(([name, weight], index) => {
    const value = index === entries.length - 1 ? remaining : Math.min(remaining, Math.round(total * weight))
    remaining -= value
    return [name, value]
  }))
}

function subtract(overall, active) {
  return Object.fromEntries(Object.entries(overall).map(([name, count]) => [name, Math.max(0, count - (active[name] || 0))]))
}

export function distributionForMode(records, kind, mode) {
  const allKey = `${kind}_dist`
  const activeKey = `${kind}_dist_active`
  const distribution = {}
  let mock = false
  const weights = kind === 'source' ? SOURCE_WEIGHTS : MEDIUM_WEIGHTS
  for (const record of records) {
    const hasOverall = Object.values(record[allKey] || {}).some(value => Number(value) > 0)
    const overall = hasOverall ? record[allKey] : allocate(Number(record.total || 0), weights)
    if (!hasOverall) mock = true
    let selected = overall
    if (mode !== 'all') {
      const hasActive = Object.hasOwn(record, activeKey)
      const allRows = Number(record.total || 0)
      const activeShare = allRows && record.channel_dist?.主动 != null
        ? Math.min(1, Number(record.channel_dist.主动) / allRows)
        : 0.5
      const active = hasActive ? record[activeKey] : Object.fromEntries(Object.entries(overall).map(([name, count]) => [name, Math.round(count * activeShare)]))
      if (!hasActive) mock = true
      selected = mode === 'active' ? active : subtract(overall, active)
    }
    for (const [name, value] of Object.entries(selected)) distribution[name] = (distribution[name] || 0) + Number(value || 0)
  }
  return { distribution, mock }
}
