const XLSX = require('xlsx');

function buildDashboardWorkbook(records, { from = '', to = '' } = {}) {
  if (from && to && from > to) throw new Error('开始日期不能晚于结束日期');
  const selected = (records || []).filter(record => record.date && (!from || record.date >= from) && (!to || record.date <= to));
  if (!selected.length) throw new Error('当前日期范围没有可导出的统计数据');

  const book = XLSX.utils.book_new();
  const append = (name, rows, headers) => {
    const sheet = XLSX.utils.json_to_sheet(rows, { header: headers });
    XLSX.utils.book_append_sheet(book, sheet, name);
  };
  append('每日指标', selected.map(record => ({
    日期: record.date,
    'Query 总数': record.total ?? record.query_total ?? '',
    总用户数: record.total_users ?? '',
    总对话数: record.total_sessions ?? '',
  })), ['日期', 'Query 总数', '总用户数', '总对话数']);

  const distribution = (field, label) => selected.flatMap(record =>
    Object.entries(record[field] || {}).map(([name, count]) => ({ 日期: record.date, [label]: name, Query数: count }))
  );
  append('一级场景', distribution('scene_dist_all', '场景'), ['日期', '场景', 'Query数']);
  append('来源分布', distribution('source_dist', '来源'), ['日期', '来源', 'Query数']);
  append('终端类型', distribution('medium_dist', '终端'), ['日期', '终端', 'Query数']);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = { buildDashboardWorkbook };
