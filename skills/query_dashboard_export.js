// Query dashboard export link backed by the same filtered Excel endpoint as the page.
const fs = require('node:fs');
const path = require('node:path');

function createExport(input = {}, history, context = {}) {
  if (!context.admin?.id) throw new Error('请先登录工作台');
  const records = history?.records || [];
  const from = input.from || records[0]?.date || '';
  const to = input.to || records.at(-1)?.date || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw new Error('日期范围无效');
  const days = records.filter(record => record.date >= from && record.date <= to).length;
  if (!days) return { status: 'no_data', from, to, reason: '所选日期没有可导出的 Query 统计数据' };
  const params = new URLSearchParams({ type: 'dashboard', from, to });
  return { status: 'ready', from, to, days, source: 'Query 分析看板同源历史统计',
    files: [{ name: `Query分析_${from}_${to}.xlsx`, url: `/api/pipeline/download?${params}` }] };
}

module.exports = {
  name: 'query_dashboard_export',
  description: '生成当前日期范围 Query 分析看板 Excel 的下载链接；包含每日指标、一级场景、来源分布、终端类型。任务标注结果请用 pipeline_task_read 的 download。',
  parameters: { type: 'object', properties: {
    from: { type: 'string', description: '开始日期 YYYY-MM-DD，含当天' },
    to: { type: 'string', description: '结束日期 YYYY-MM-DD，含当天' },
  } },
  execute: async (input, context) => {
    const file = process.env.QUERY_ANALYSIS_STATS_FILE || path.join(__dirname, '..', 'data', 'pipeline', 'stats_history.json');
    if (!fs.existsSync(file)) return { status: 'unavailable', reason: 'Query 分析统计数据尚未接入' };
    return createExport(input, JSON.parse(fs.readFileSync(file, 'utf8')), context);
  },
  createExport,
};
