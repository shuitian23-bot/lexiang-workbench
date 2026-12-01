// Read-only Query dashboard evidence for the workbench AI assistant.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const DEFAULT_FILE = path.join(__dirname, '..', 'data', 'pipeline', 'stats_history.json');
let cachedPath, cachedMtime, cachedData;

function loadHistory(file = process.env.QUERY_ANALYSIS_STATS_FILE || DEFAULT_FILE) {
  const stat = fs.statSync(file);
  if (cachedPath !== file || cachedMtime !== stat.mtimeMs) {
    cachedData = JSON.parse(fs.readFileSync(file, 'utf8'));
    cachedPath = file;
    cachedMtime = stat.mtimeMs;
  }
  return cachedData;
}

function mergeCounts(records, field) {
  const counts = {};
  for (const record of records) {
    for (const [name, raw] of Object.entries(record[field] || {})) {
      const value = Number(raw);
      if (Number.isFinite(value) && value >= 0) counts[name] = (counts[name] || 0) + value;
    }
  }
  return counts;
}

function top(counts, limit) {
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
    .slice(0, limit).map(([name, count]) => ({ name, count }));
}

function resolveScenePath(label, paths) {
  const name = String(label || '').trim();
  if (!name) return null;
  if (paths.includes(name)) return name;
  const roots = [...new Set(paths.map(value => value.split('/')[0].trim()))];
  return roots.includes(name) ? name : null;
}

function sceneQueryRequest(input) {
  const from = String(input.from || ''), to = String(input.to || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw new Error('日期范围无效');
  const scene = String(input.scene || input.name || '').trim();
  if (!scene) throw new Error('必须指定最终场景路径');
  const mode = input.mode || 'all';
  if (!['all', 'active', 'passive', 'noactivity'].includes(mode)) throw new Error('场景模式无效');
  const result = { from, to, scene, mode, limit: Math.min(100, Math.max(1, Number(input.limit) || 20)), offset: Math.max(0, Number(input.offset) || 0) };
  if (input.baseline_from || input.baseline_to) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.baseline_from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(input.baseline_to || '') || input.baseline_from > input.baseline_to || input.baseline_to >= from) throw new Error('基准期日期无效');
    result.baseline_from = input.baseline_from;
    result.baseline_to = input.baseline_to;
  }
  return result;
}

function querySceneDetails(input) {
  const request = sceneQueryRequest(input);
  const db = process.env.QUERY_ANALYSIS_DETAIL_DB;
  if (!db || !fs.existsSync(db)) return Promise.resolve({ status: 'unavailable', reason: '尚未接入已分类 Query 明细索引' });
  const script = path.join(__dirname, '..', 'scripts', 'scene_query_index.py');
  const args = [script, 'query', '--db', db, '--from', request.from, '--to', request.to,
    '--scene', request.scene, '--mode', request.mode, '--limit', String(request.limit), '--offset', String(request.offset)];
  if (request.baseline_from) args.push('--baseline-from', request.baseline_from, '--baseline-to', request.baseline_to);
  return new Promise((resolve, reject) => execFile(process.env.PYTHON_BIN || 'python3', args, { maxBuffer: 4 * 1024 * 1024 },
    (error, stdout, stderr) => error ? reject(new Error(stderr || error.message)) : resolve(JSON.parse(stdout))));
}

function keywordQueryRequest(input) {
  const keyword = String(input.keyword || '').trim();
  if (!keyword || keyword.length > 100) throw new Error('关键词长度应为 1～100 个字符');
  const from = String(input.from || ''), to = String(input.to || '');
  if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) || (from && to && from > to)) throw new Error('日期范围无效');
  const mode = input.mode || 'all';
  if (!['all', 'active', 'passive'].includes(mode)) throw new Error('关键词查询模式无效');
  return { keyword, mode, ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

function searchKeywordQueries(input) {
  const request = keywordQueryRequest(input);
  const db = process.env.QUERY_ANALYSIS_DETAIL_DB;
  if (!db || !fs.existsSync(db)) return Promise.resolve({ status: 'unavailable', reason: '尚未接入完整 Query 明细索引，无法进行关键词统计' });
  const script = path.join(__dirname, '..', 'scripts', 'scene_query_index.py');
  const args = [script, 'search', '--db', db, '--keyword', request.keyword, '--mode', request.mode];
  if (request.from) args.push('--from', request.from);
  if (request.to) args.push('--to', request.to);
  return new Promise((resolve, reject) => execFile(process.env.PYTHON_BIN || 'python3', args,
    { maxBuffer: 4 * 1024 * 1024, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } },
    (error, stdout, stderr) => error ? reject(new Error(stderr || error.message)) : resolve(JSON.parse(stdout))));
}

function selectedRange(data, input) {
  const all = data.records || [];
  const from = input.from || all[0]?.date || '';
  const to = input.to || all.at(-1)?.date || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    throw new Error('from/to 需要有效的 YYYY-MM-DD 起止日期');
  }
  return { from, to, records: all.filter(row => row.date >= from && row.date <= to) };
}

function rollingCount(records, index, key) {
  if (records.length === 1) return records[0][key === 'users' ? 'total_users' : 'total_sessions'] ?? null;
  const positions = records.map(record => index?.dates?.indexOf(record.date) ?? -1);
  if (positions.some(position => position < 0)) return null;
  const first = Math.min(...positions), last = Math.max(...positions);
  return last - first + 1 === records.length ? index[key]?.[first]?.[last] ?? null : null;
}

function examples(records, select, limit) {
  const counts = {};
  let coveredDays = 0;
  for (const record of records) {
    const source = select(record);
    if (!source) continue;
    coveredDays++;
    for (const [query, raw] of Object.entries(source)) {
      const count = Number(raw);
      if (Number.isFinite(count) && count > 0) counts[query] = (counts[query] || 0) + count;
    }
  }
  return { rows: top(counts, limit).map(row => ({ query: row.name, count: row.count })), coveredDays,
    ranking: '按每日高频候选 Query 汇总；跨日期排名仅在候选范围内' };
}

function analyzeQuery(input = {}, data = loadHistory()) {
  const { from, to, records } = selectedRange(data, input);
  const metric = input.metric || 'overview';
  const mode = input.mode || 'all';
  const limit = Math.min(20, Math.max(1, Number(input.limit) || 10));
  const base = { metric, from, to, days: records.length, source: 'Query 分析看板同源历史统计', updatedAt: data.last_updated || null };
  if (!records.length) return { ...base, status: 'no_data' };
  const withCoverage = (field, value) => {
    const coveredDays = records.filter(row => row[field]).length;
    return { ...base, status: coveredDays ? (coveredDays === records.length ? 'ready' : 'partial') : 'unavailable',
      mode, coveredDays, missingDays: records.length - coveredDays, ...value };
  };
  if (metric === 'overview') {
    const ratingDays = records.filter(row => row.rating).length;
    const ratings = { good_cs: 0, good_native: 0, bad_cs: 0, bad_native: 0 };
    for (const record of records) for (const key of Object.keys(ratings)) ratings[key] += Number(record.rating?.[key] || 0);
    return { ...base, status: 'ready', totalQueries: records.reduce((sum, row) => sum + Number(row.total || 0), 0),
      uniqueUsers: rollingCount(records, data.rolling_identity_counts, 'users'),
      uniqueSessions: rollingCount(records, data.rolling_identity_counts, 'sessions'),
      ratings: ratingDays ? ratings : null, ratingDays,
      formulas: { totalQueries: '所选日期 Query 记录数求和', uniqueUsers: '所选日期 UID 跨天去重', uniqueSessions: '所选日期对话 ID 跨天去重' } };
  }
  if (metric === 'scene' || metric === 'scene3') {
    const field = metric === 'scene3' ? (mode === 'noactivity' ? 'scene3_dist_active_no_activity' : 'scene3_dist_semantic')
      : ({ all: 'scene_dist_all', active: 'scene_dist_active', semantic: 'scene_dist_semantic', noactivity: 'scene_dist_active_no_activity' }[mode]);
    if (!field) throw new Error('该场景模式无效');
    const eligible = mode === 'noactivity' ? records.filter(row => row.scene_stats_status === 'ready') : records;
    const counts = mergeCounts(eligible, field);
    const value = { top: top(counts, limit), denominator: Object.values(counts).reduce((a, b) => a + b, 0),
      ruleVersions: mode === 'noactivity' ? [...new Set(eligible.map(row => row.activity_query_summary?.rule_version).filter(Boolean))] : [] };
    if (mode !== 'noactivity') return withCoverage(field, value);
    const coveredDays = eligible.filter(row => row[field]).length;
    return { ...base, status: coveredDays ? (coveredDays === records.length ? 'ready' : 'partial') : 'unavailable',
      mode, coveredDays, missingDays: records.length - coveredDays, ...value,
      reason: coveredDays === records.length ? '' : '部分日期缺少完整活动配置覆盖，去活动统计未就绪' };
  }
  if (metric === 'bu' || metric === 'bu_detail') {
    const field = { all: 'bu_dist_all', active: 'bu_dist_active', passive: 'bu_dist_passive' }[mode];
    if (!field) throw new Error('BU 模式仅支持 all/active/passive');
    const ruleVersions = [...new Set(records.map(row => row.bu_rule_digest).filter(Boolean))];
    if (metric === 'bu') return withCoverage(field, { top: top(mergeCounts(records, field), limit), denominator: Object.values(mergeCounts(records, field)).reduce((a, b) => a + b, 0), ruleVersions,
      formula: '该 BU 入选 Query 数 ÷ 当前模式全部 BU 入选 Query 数' });
    const bu = String(input.bu || '');
    const dimension = { category: 'category', product: 'product' }[input.dimension];
    if (!bu || !dimension) throw new Error('bu_detail 需要 bu 和 dimension=category/product');
    const counts = {};
    let coveredDays = 0;
    for (const record of records) {
      const source = record.bu_details?.[mode]?.[bu]?.[dimension];
      if (!source) continue;
      coveredDays++;
      for (const [name, raw] of Object.entries(source)) counts[name] = (counts[name] || 0) + Number(raw || 0);
    }
    return { ...base, status: coveredDays ? (coveredDays === records.length ? 'ready' : 'partial') : 'unavailable', bu, mode, dimension, coveredDays, missingDays: records.length - coveredDays, ruleVersions,
      top: top(counts, limit), denominator: Object.values(counts).reduce((a, b) => a + b, 0) };
  }
  if (metric === 'source' || metric === 'medium') {
    const field = `${metric}_dist`;
    const all = mergeCounts(records, field), active = mergeCounts(records, `${field}_active`);
    if (mode !== 'all' && mode !== 'active' && mode !== 'passive') throw new Error('来源/终端模式仅支持 all/active/passive');
    if (mode !== 'all' && !records.some(row => row[`${field}_active`])) {
      return { ...base, status: 'unavailable', mode, reason: '所选日期缺少主动来源/终端明细，无法计算该模式' };
    }
    const counts = mode === 'active' ? active : mode === 'passive'
      ? Object.fromEntries(Object.entries(all).map(([name, count]) => [name, Math.max(0, count - (active[name] || 0))])) : all;
    return withCoverage(mode === 'all' ? field : `${field}_active`, { top: top(counts, limit), denominator: Object.values(counts).reduce((a, b) => a + b, 0) });
  }
  if (metric === 'channel') {
    const counts = mergeCounts(records, 'channel_dist');
    return withCoverage('channel_dist', { top: top(counts, limit), denominator: Object.values(counts).reduce((a, b) => a + b, 0) });
  }
  if (metric === 'daily') {
    const rows = records.filter(row => row.total != null || row.daily_volume?.[row.date] != null)
      .map(row => ({ date: row.date, count: Number(row.total ?? row.daily_volume[row.date]) }));
    return { ...base, status: rows.length ? (rows.length === records.length ? 'ready' : 'partial') : 'unavailable',
      coveredDays: rows.length, missingDays: records.length - rows.length, rows, formula: '每日 Query 记录数' };
  }
  if (metric === 'scene_trend' || metric === 'activity_trend' || metric === 'query_type_trend') {
    const field = metric === 'activity_trend' ? 'daily_active_scene_no_activity'
      : metric === 'query_type_trend' ? 'daily_query_type'
        : ({ all: 'scene_dist_all', active: 'scene_dist_active', semantic: 'scene_dist_semantic', noactivity: 'scene_dist_active_no_activity' }[mode]);
    if (!field) throw new Error('该趋势模式无效');
    const rows = records.filter(row => (metric !== 'activity_trend' && mode !== 'noactivity') || row.scene_stats_status === 'ready')
      .map(row => ({ date: row.date, counts: metric === 'scene_trend' ? row[field] : row[field]?.[row.date] }))
      .filter(row => row.counts && typeof row.counts === 'object');
    return { ...base, mode, status: rows.length ? (rows.length === records.length ? 'ready' : 'partial') : 'unavailable',
      coveredDays: rows.length, missingDays: records.length - rows.length, rows,
      reason: rows.length === records.length ? '' : metric === 'activity_trend' || mode === 'noactivity' ? '部分日期缺少完整活动配置覆盖' : '部分日期缺少该趋势统计' };
  }
  if (metric === 'hot') {
    if (!['all', 'active', 'passive'].includes(mode)) throw new Error('热门 Query 模式仅支持 all/active/passive');
    const counts = {};
    let coveredDays = 0;
    for (const record of records) {
      const rows = record.hot_queries_top20?.[mode];
      if (!Array.isArray(rows)) continue;
      coveredDays++;
      for (const row of rows) {
        if (!row.query || !Number.isFinite(Number(row.count))) continue;
        counts[row.query] = (counts[row.query] || 0) + Number(row.count);
      }
    }
    return { ...base, mode, status: coveredDays ? (records.length === 1 && coveredDays === 1 ? 'ready' : 'partial') : 'unavailable',
      coveredDays, missingDays: records.length - coveredDays, ranking: 'daily_top_candidates',
      reason: records.length > 1 ? '跨日期只汇总每日高频候选，不能代表全量 Query 精确 Top' : '',
      top: top(counts, limit).map(row => ({ query: row.name, count: row.count })) };
  }
  if (metric === 'product') return withCoverage('product_dist', { top: top(mergeCounts(records, 'product_dist'), limit),
    note: '商品词典匹配计数；一条 Query 可命中多个商品类别' });
  if (metric === 'query_examples') {
    const dimension = input.dimension;
    const name = input.dimension === 'bu_product' && input.name === '产品线未识别' ? '未细分' : String(input.name || '');
    const bu = String(input.bu || '');
    if (!name) throw new Error('query_examples 需要 name');
    let select;
    if (dimension === 'scene3') {
      if (mode === 'noactivity') return { ...base, status: 'unavailable', reason: '去活动 Query 视图尚无同口径的代表 Query 明细' };
      select = record => record.scene_query_examples?.[name];
    } else if (dimension === 'product') select = record => record.product_query_examples?.[name];
    else if (dimension === 'bu_category' || dimension === 'bu_product') {
      if (!bu) throw new Error('BU Query 示例需要 bu');
      const key = dimension === 'bu_category' ? 'category_queries' : 'product_queries';
      select = record => record.bu_details?.[mode]?.[bu]?.[key]?.[name];
    } else throw new Error('不支持的 Query 示例维度');
    const result = examples(records, select, limit);
    return { ...base, status: result.coveredDays ? (result.coveredDays === records.length ? 'ready' : 'partial') : 'unavailable',
      dimension, name, bu: bu || null, mode, ...result, missingDays: records.length - result.coveredDays };
  }
  if (metric === 'interaction') {
    const period = { day: 'day', week: 'week', month: 'month' }[input.period || 'day'];
    if (!period) throw new Error('period 仅支持 day/week/month');
    const periodFrom = period === 'month' ? from.slice(0, 7) : from;
    const periodTo = period === 'month' ? to.slice(0, 7) : to;
    const rows = (data.filtered_interaction_dist?.periods?.[period] || []).filter(row => row.period >= periodFrom && row.period <= periodTo);
    return { ...base, status: rows.length ? 'ready' : 'unavailable', period, rows: rows.slice(-limit),
      formula: '过滤后 Query 数 ÷ 同周期独立 UID 数', filterStatus: data.filtered_interaction_dist?.filter_status || null };
  }
  throw new Error('不支持的 Query 分析指标');
}

module.exports = {
  name: 'query_analysis',
  description: '只读查询 Query 分析看板同源指标、分布、趋势和真实分类明细。按关键词从全部已索引 Query 中查频次 Top10 时调用 metric=keyword_queries 并传 keyword；某场景上涨的具体 Query 用 metric=scene_queries。hot 仅是每日高频候选汇总，跨日期不能当全量精确排名。',
  parameters: { type: 'object', properties: {
    from: { type: 'string', description: '开始日期 YYYY-MM-DD，含当天' },
    to: { type: 'string', description: '结束日期 YYYY-MM-DD，含当天' },
    metric: { type: 'string', enum: ['overview', 'scene', 'scene3', 'channel', 'daily', 'scene_trend', 'query_type_trend', 'activity_trend', 'hot', 'bu', 'bu_detail', 'source', 'medium', 'product', 'query_examples', 'scene_queries', 'keyword_queries', 'interaction'] },
    keyword: { type: 'string', description: '在 Query 原文中查找的字面关键词，如乐豆' },
    mode: { type: 'string', enum: ['all', 'active', 'passive', 'semantic', 'noactivity'] },
    bu: { type: 'string', description: 'BU 名称：消费、SMB、政企、其他' },
    dimension: { type: 'string', enum: ['category', 'product', 'scene3', 'bu_category', 'bu_product'] },
    name: { type: 'string', description: '待查看代表 Query 的分类项完整名称' },
    scene: { type: 'string', description: '最终 scene / scene2 / scene3 路径；可只传一级或前两级' },
    baseline_from: { type: 'string', description: '可选基准期开始日期，用于精确 Query 增减对比' },
    baseline_to: { type: 'string', description: '可选基准期结束日期' },
    offset: { type: 'integer', minimum: 0, description: '明细分页起点' },
    period: { type: 'string', enum: ['day', 'week', 'month'] },
    limit: { type: 'integer', minimum: 1, maximum: 20 }
  } },
  execute: async input => input.metric === 'scene_queries' ? querySceneDetails(input) : input.metric === 'keyword_queries' ? searchKeywordQueries(input) : analyzeQuery(input),
  analyzeQuery, resolveScenePath, sceneQueryRequest, querySceneDetails, keywordQueryRequest, searchKeywordQueries
};
