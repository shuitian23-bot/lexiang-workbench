// 仅供本地 POC 展示列表形态；不参与真实查询、导出或 AI 助手回答。
export function createKeywordQueryPreview() {
  const topQueries = [
    ['乐豆怎么用', 128],
    ['乐豆可以提现吗', 96],
    ['乐豆多久过期', 74],
    ['乐豆在哪里查看', 63],
    ['乐豆能兑换什么', 51],
    ['乐豆怎么获得', 44],
    ['乐豆兑换失败怎么办', 35],
    ['乐豆能和优惠券一起用吗', 26],
    ['乐豆活动什么时候结束', 18],
    ['我的乐豆怎么没到账', 8]
  ].map(([query, count]) => ({ query, count }))

  return {
    status: 'ready',
    mock: true,
    keyword: '乐豆',
    from: '2026-11-13',
    to: '2026-11-15',
    matched_count: topQueries.reduce((sum, row) => sum + row.count, 0),
    distinct_queries: topQueries.length,
    top_queries: topQueries
  }
}
