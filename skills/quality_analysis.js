// Read-only quality analysis. This Skill never consumes the front-end demo generator.
const fs = require('node:fs');

const INDICATORS = {
  native_thumbdown_rate: { numerator: 'native_thumbdown_cases', denominator: 'native_active_queries', formula: '原生点踩 case 数 ÷ 原生主动 Query 数' },
  native_low_satisfaction_rate: { numerator: 'native_low_satisfaction_cases', denominator: 'native_survey_samples', formula: '原生低满意 case 数 ÷ 原生弹窗样本数' },
  cs_thumbdown_rate: { numerator: 'cs_thumbdown_cases', denominator: 'cs_query_count', formula: '客服点踩 case 数 ÷ 智能客服 Query 数' },
  cs_transfer_rate: { numerator: 'cs_transfer_count', denominator: 'cs_query_count', formula: '转人工数 ÷ 智能客服 Query 数' },
  first_token_avg: { field: 'first_token_avg', formula: '首 token 平均耗时；跨日聚合需原始耗时或服务端汇总' },
  first_token_p90: { field: 'first_token_p90', formula: '首 token 耗时 P90；跨日不可平均每日 P90' },
  first_token_p95: { field: 'first_token_p95', formula: '首 token 耗时 P95；跨日不可平均每日 P95' },
  first_token_p99: { field: 'first_token_p99', formula: '首 token 耗时 P99；跨日不可平均每日 P99' },
  avg_turns: { field: 'avg_turns', formula: '平均对话轮数；跨日聚合需会话明细或服务端汇总' },
  avg_interactions: { field: 'avg_interactions', formula: '人均交互次数；跨日需独立 UID 去重后重算' },
  multi_turn_rate: { numerator: 'multi_turn_sessions', denominator: 'session_count', formula: '多轮对话数 ÷ 对话数' },
  error_rate: { numerator: 'error_cases', denominator: 'case_count', formula: '异常 case 数 ÷ 总 case 数' },
  mcp_error_count: { sum: 'mcp_error_count', formula: '所选日期 MCP 异常次数求和' },
  osat: { field: 'osat', formula: 'OSAT 调查得分；跨日需按有效样本重算' },
  nps: { field: 'nps', formula: 'NPS 调查得分；跨日需按有效样本重算' },
};

function analyzeQuality(input = {}, data) {
  if (!data || data.source === 'mock' || !Array.isArray(data.daily || data.records)) {
    return { status: 'unavailable', reason: '质量分析真实统计数据尚未接入' };
  }
  const all = data.daily || data.records;
  const from = input.from || all[0]?.date || '';
  const to = input.to || all.at(-1)?.date || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw new Error('日期范围无效');
  const selected = all.filter(row => row.date >= from && row.date <= to);
  const base = { metric: input.metric || 'indicator', from, to, version: data.version || null,
    updatedAt: data.last_updated || null, source: '质量分析真实统计', coveredDays: selected.length };
  if (!selected.length) return { ...base, status: 'no_data' };
  if (input.metric === 'cases') return { ...base, status: 'unavailable', reason: '质量 case 明细接口尚未接入' };
  if (!['indicator', 'trend'].includes(input.metric || 'indicator')) throw new Error('质量分析指标类型无效');
  const indicator = input.indicator;
  const definition = INDICATORS[indicator];
  if (!definition) throw new Error('不支持的质量指标');
  const valueFor = rows => {
    if (definition.numerator) {
      if (rows.some(row => row[definition.numerator] == null || row[definition.denominator] == null)) return { status: 'unavailable', reason: '缺少分子或分母' };
      const numerator = rows.reduce((sum, row) => sum + Number(row[definition.numerator]), 0);
      const denominator = rows.reduce((sum, row) => sum + Number(row[definition.denominator]), 0);
      if (!denominator) return { status: 'unavailable', reason: '分母为零', numerator, denominator };
      return { status: 'ready', numerator, denominator, value: numerator / denominator };
    }
    if (definition.sum) {
      if (rows.some(row => row[definition.sum] == null)) return { status: 'unavailable', reason: '指标数据缺失' };
      return { status: 'ready', value: rows.reduce((sum, row) => sum + Number(row[definition.sum]), 0) };
    }
    if (rows.length !== 1) return { status: 'unavailable', reason: '跨日汇总需要原始样本或服务端聚合结果' };
    return rows[0][definition.field] == null ? { status: 'unavailable', reason: '指标数据缺失' }
      : { status: 'ready', value: Number(rows[0][definition.field]) };
  };
  if (input.metric === 'trend') {
    const rows = selected.map(row => ({ date: row.date, ...valueFor([row]) }));
    const readyDays = rows.filter(row => row.status === 'ready').length;
    return { ...base, indicator, formula: definition.formula, status: readyDays ? (readyDays === selected.length ? 'ready' : 'partial') : 'unavailable',
      missingDays: selected.length - readyDays, rows };
  }
  return { ...base, indicator, formula: definition.formula, ...valueFor(selected) };
}

module.exports = {
  name: 'quality_analysis',
  description: '只读查询质量分析的真实点踩、满意度、性能、对话、异常和 OSAT/NPS 数据。未接入真实统计或 case 明细时返回 unavailable，不使用前端示例。',
  parameters: { type: 'object', properties: {
    metric: { type: 'string', enum: ['indicator', 'trend', 'cases'] },
    indicator: { type: 'string', enum: Object.keys(INDICATORS) },
    from: { type: 'string', description: '开始日期 YYYY-MM-DD，含当天' },
    to: { type: 'string', description: '结束日期 YYYY-MM-DD，含当天' },
  }, required: ['metric'] },
  execute: async input => {
    const file = process.env.QUALITY_ANALYSIS_STATS_FILE;
    if (!file || !fs.existsSync(file)) return { status: 'unavailable', reason: '质量分析真实统计接口尚未接入' };
    try { return analyzeQuality(input, JSON.parse(fs.readFileSync(file, 'utf8'))); }
    catch (error) { return { status: 'unavailable', reason: `质量统计读取失败：${error.message}` }; }
  },
  analyzeQuality,
};
