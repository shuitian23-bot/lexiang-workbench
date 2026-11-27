// 原型解读口径，使用本地演示数据。
const MOCK_YOY = {
  all: { pv: 250, uv: 26, amount: 3200, orders: 4 },
  '199话费手机馆': { pv: 260, uv: 30, amount: 1200, orders: 4 },
  '3月20日配件': { pv: 40, uv: 8, amount: 500, orders: 2 },
  小新Pro13新品推广: { pv: 900, uv: 80, amount: 15000, orders: 12 },
  百度SEM: { pv: 500, uv: 45, amount: 3500, orders: 8 },
  抖音信息流: { pv: 800, uv: 70, amount: 10000, orders: 9 },
  盒内链接二维码: { pv: 60, uv: 12, amount: 600, orders: 3 },
  朋友圈广告: { pv: 10, uv: 2, amount: 0, orders: 0 }
}
function fmt(n) {
  return (Math.round(n * 100) / 100).toLocaleString('zh-CN')
}
function pct(cur, prev) {
  if (prev === null || prev === undefined) return null
  if (!prev || prev <= 0) return cur > 0 ? '较上期新增' : cur === 0 ? '持平' : ''
  const d = (cur - prev) / prev
  if (Math.abs(d) < 0.005) return '持平'
  return (d > 0 ? '+' : '') + (d * 100).toFixed(1) + '%'
}
function agg(rows, key) {
  return rows.reduce((s, c) => s + (c[key] || 0), 0)
}

export function buildInsightExport(rows, f) {
  const empty = {
    scope: '当前筛选范围暂无数据',
    summary: '—',
    cmp: '—',
    yoy: '—',
    trend: '—',
    mov: '—',
    note: '—'
  }
  const dates = [...new Set(rows.map((c) => c.date))].sort()
  if (!dates.length) return empty
  const latest = dates[dates.length - 1]
  const latestRows = rows.filter((c) => c.date === latest)
  const prevDate = dates.length > 1 ? dates[dates.length - 2] : null
  const prevRows = prevDate ? rows.filter((c) => c.date === prevDate) : null
  const sum = (k) => agg(latestRows, k)
  const pvT = sum('pv'),
    uvT = sum('uv'),
    amountT = sum('amount'),
    ordersT = sum('orders')
  const plans = new Set(latestRows.map((c) => c.plan)).size
  const medias = new Set(latestRows.map((c) => c.media)).size
  const codes = new Set(latestRows.map((c) => c.code)).size
  const pvP = prevRows ? agg(prevRows, 'pv') : null
  const amountP = prevRows ? agg(prevRows, 'amount') : null
  const ordersP = prevRows ? agg(prevRows, 'orders') : null
  const yoyKey =
    f.code !== '所有' ? null : f.plan !== '所有' ? f.plan : f.media !== '所有' ? f.media : 'all'
  let yoyTxt = f.code !== '所有' ? '监测码粒度暂不提供同比（口径约定）' : '所选粒度暂无去年同期数据'
  if (yoyKey && MOCK_YOY[yoyKey]) {
    const y = MOCK_YOY[yoyKey]
    const amtPct = amountT > 0 || y.amount > 0 ? pct(amountT, y.amount) : ''
    const pvPct = pvT > 0 || y.pv > 0 ? pct(pvT, y.pv) : ''
    yoyTxt = `支付金额 ${amtPct || '持平'}（去年同期 ¥${fmt(y.amount)} → 本期 ¥${fmt(amountT)}）；PV ${pvPct || '持平'}`
  }
  const last7 = dates.slice(-7)
  const trend = last7.map((d) => ({
    date: d,
    pv: agg(
      rows.filter((c) => c.date === d),
      'pv'
    )
  }))
  let trendTxt = '筛选范围内仅 1 天数据，暂无法形成趋势'
  if (trend.length >= 2) {
    const first = trend[0],
      last = trend[trend.length - 1]
    const up = last.pv > first.pv * 1.1,
      down = last.pv < first.pv * 0.9
    const dir = up ? '上升' : down ? '下降' : '波动'
    let peak = trend[0],
      valley = trend[0]
    trend.forEach((t) => {
      if (t.pv > peak.pv) peak = t
      if (t.pv < valley.pv) valley = t
    })
    trendTxt = `近 ${trend.length} 日 PV 整体${dir}，峰值 ${fmt(peak.pv)}（${peak.date.slice(5)}），谷值 ${fmt(valley.pv)}（${valley.date.slice(5)}）`
  }
  const movs = []
  if (pvP !== null) {
    const pp = pct(pvT, pvP)
    if (pp && pp !== '持平') {
      const d = (pvT - pvP) / pvP
      if (Math.abs(d) >= 0.2) movs.push(`PV ${pp}（${fmt(pvP)} → ${fmt(pvT)}）`)
    }
  }
  if (ordersP !== null) {
    const d = ordersP > 0 ? (ordersT - ordersP) / ordersP : ordersT > 0 ? 1 : 0
    if (ordersP > 0 && Math.abs(d) >= 0.2)
      movs.push(`支付订单数 ${pct(ordersT, ordersP)}（${fmt(ordersP)} → ${fmt(ordersT)}）`)
  }
  if (amountP !== null && (amountP > 0 || amountT > 0)) {
    const d = amountP > 0 ? (amountT - amountP) / amountP : 0
    if (amountP > 0 && Math.abs(d) >= 0.2)
      movs.push(`支付金额 ${pct(amountT, amountP)}（${fmt(amountP)} → ${fmt(amountT)}）`)
  }
  const scopeParts = []
  if (f.unit !== '所有') scopeParts.push(`业务单元 ${f.unit}`)
  if (f.plan !== '所有') scopeParts.push(`计划 ${f.plan}`)
  if (f.media !== '所有') scopeParts.push(`媒体 ${f.media}`)
  if (f.code !== '所有') scopeParts.push(`监测码 ${f.code}`)
  const scopeFilter = scopeParts.length ? scopeParts.join(' · ') : '全量'
  return {
    scope: `${scopeFilter} · 日期 ${f.dateFrom} ~ ${f.dateTo} · 最近完整数据日 ${latest}`,
    summary:
      `${latest} 共监测 ${codes} 个监测码，覆盖 ${plans} 个广告计划、${medias} 个媒体，合计 PV ${fmt(pvT)}、UV ${fmt(uvT)}、支付订单 ${ordersT} 单、支付金额 ¥${fmt(amountT)}` +
      (pvP !== null ? `；PV 环比 ${pct(pvT, pvP)}（${fmt(pvP)} → ${fmt(pvT)}）` : '') +
      '。',
    cmp: `PV ${fmt(pvT)} ${pvP !== null ? '环比 ' + pct(pvT, pvP) : '暂无环比基期'}；支付金额 ¥${fmt(amountT)} ${amountP !== null ? '环比 ' + pct(amountT, amountP) : '暂无环比基期'}；支付订单 ${ordersT} 单 ${ordersP !== null ? '环比 ' + pct(ordersT, ordersP) : '暂无环比基期'}`,
    yoy: yoyTxt,
    trend: trendTxt,
    mov: movs.length ? movs.join('；') : '核心指标环比变化均在 ±20% 以内，无明显异动',
    note: '基于渠道转化数据（汇总层）聚合计算，环比基期为筛选范围内前一有数据日，同比仅在广告计划/媒体粒度有去年数据时展示；订单明细为渠道转化数据的下一层明细。'
  }
}
