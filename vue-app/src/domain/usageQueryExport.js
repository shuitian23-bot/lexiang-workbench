import { getUsageReport } from './usageDashboard.js'

const endpoint = '/api/harness/usage-queries'
const requestOptions = { cache: 'no-store', credentials: 'same-origin', redirect: 'error' }

export async function canDownloadQueries(sandbox, signal) {
  if (sandbox) return true // Only the isolated demo role can enter. No server requests.
  const response = await fetch(endpoint + '/access', { ...requestOptions, signal })
  return response.ok && (await response.json()).canExport === true
}

// The daily workbook has totals only. In isolated mode use a short, labelled
// fixture for each selected day. Never reconstruct queries from real totals.
function demoFile(startDate, endDate, source) {
  const examples = ['昨天各渠道的订单量是多少？', '帮我分析本周会员增长情况', '哪些商品的库存需要补充？']
  const rows = ['\uFEFF提问时间（北京时间）,Query ID,Query 内容,数据来源']
  const counts = source === 'sample'
    ? new Map(getUsageReport({ startDate, endDate }).trend.map(day => [day.date, day.queries]))
    : null
  for (let time = Date.parse(startDate); time <= Date.parse(endDate); time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10)
    const count = counts ? counts.get(day) || 0 : examples.length
    for (let index = 0; index < count; index++) {
      const clock = new Date(time + 9 * 3600000 + index * 60000).toISOString().slice(11, 19)
      rows.push([day + ' ' + clock, 'DEMO-' + day + '-' + (index + 1), examples[index % examples.length], '模拟'].join(','))
    }
  }
  return new Blob([rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })
}

export async function queryFile({ sandbox, source, startDate, endDate }, signal) {
  const range = startDate + '_' + endDate + '.csv'
  if (sandbox || source === 'sample') {
    return { name: 'Query明细_模拟_' + range, blob: demoFile(startDate, endDate, source) }
  }
  const params = new URLSearchParams({ startDate, endDate })
  const response = await fetch(endpoint + '/export?' + params, { ...requestOptions, signal })
  if (response.status === 204) return { message: '所选日期内没有可下载的工作台提问。' }
  if (response.status === 401 || response.status === 403) {
    return { denied: true, message: '登录已失效或没有下载权限，请使用管理员账号重新登录。' }
  }
  if (response.status === 413) return { message: '明细较多，请缩短日期范围后分批下载。' }
  if (!response.ok || !/^text\/csv(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    throw new Error('Query export unavailable')
  }
  const blob = await response.blob()
  if (!blob.size) throw new Error('Empty Query export')
  return { name: 'Query明细_' + range, blob }
}
