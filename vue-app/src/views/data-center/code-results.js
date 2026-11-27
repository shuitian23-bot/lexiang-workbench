// 监测码结果文件与详情明细导出的字段口径（V5.0）。
// 结果文件 9 列：广告计划名称、媒介分组名称、媒介平台名称、投放地址、创建人、开始时间、结束时间、监测码、追踪链接。
export const CODE_RESULT_COLUMNS = [
  ['plan', '广告计划名称'],
  ['group', '媒介分组名称'],
  ['media', '媒介平台名称'],
  ['addr', '投放地址'],
  ['creator', '创建人'],
  ['start', '开始时间'],
  ['end', '结束时间'],
  ['code', '监测码'],
  ['url', '追踪链接']
]

// 详情明细导出在结果列基础上追加「状态」列。
export const CODE_DETAIL_COLUMNS = [
  ...CODE_RESULT_COLUMNS,
  ['status', '状态']
]

function statusText(code) {
  return code.status === 'disabled' ? '已停用' : '统计中'
}

export function codeResultRows(codes, creator, opts = {}) {
  const cols = opts.includeStatus ? CODE_DETAIL_COLUMNS : CODE_RESULT_COLUMNS
  const head = cols.map(([, label]) => label)
  const body = codes.map((code) =>
    cols.map(([key]) => {
      if (key === 'creator') return String(creator || code.creator || '')
      if (key === 'status') return statusText(code)
      return String(code[key] ?? '')
    })
  )
  return [head, ...body]
}
