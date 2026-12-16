const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeQuery } = require('../skills/query_analysis');

const data = {
  records: [
    { date: '2026-10-17', total: 5, total_users: 3, total_sessions: 4,
      scene_dist_all: { Buy: 3, Support: 2 }, bu_dist_all: { 消费: 3, SMB: 1 },
      bu_details: { all: { 消费: { category: { 笔记本: 2 }, category_queries: { 笔记本: { 推荐电脑: 2 } } } } },
      scene_query_examples: { 'Buy / 购买 / 推荐': { 推荐电脑: 2 } } },
    { date: '2026-10-18', total: 7, total_users: 4, total_sessions: 5,
      scene_dist_all: { Buy: 4, Support: 3 }, bu_dist_all: { 消费: 4, SMB: 2 },
      bu_details: { all: { 消费: { category: { 笔记本: 3 }, category_queries: { 笔记本: { 推荐电脑: 3, 买电脑: 1 } } } } },
      scene_query_examples: { 'Buy / 购买 / 推荐': { 推荐电脑: 3 } } }
  ],
  rolling_identity_counts: { dates: ['2026-10-17', '2026-10-18'], users: [[3, 6], [0, 4]], sessions: [[4, 8], [0, 5]] }
};

test('overview uses cross-day distinct counts and selected dates', () => {
  const result = analyzeQuery({ metric: 'overview', from: '2026-10-17', to: '2026-10-18' }, data);
  assert.equal(result.totalQueries, 12);
  assert.equal(result.uniqueUsers, 6);
  assert.equal(result.uniqueSessions, 8);
  assert.equal(analyzeQuery({ metric: 'overview', from: '2026-10-18', to: '2026-10-18' }, data).totalQueries, 7);
});

test('BU and Query evidence use the same time and category scope', () => {
  const input = { from: '2026-10-18', to: '2026-10-18', mode: 'all' };
  assert.deepEqual(analyzeQuery({ ...input, metric: 'bu_detail', bu: '消费', dimension: 'category' }, data).top,
    [{ name: '笔记本', count: 3 }]);
  assert.deepEqual(analyzeQuery({ ...input, metric: 'query_examples', bu: '消费', dimension: 'bu_category', name: '笔记本' }, data).rows,
    [{ query: '推荐电脑', count: 3 }, { query: '买电脑', count: 1 }]);
  assert.equal(analyzeQuery({ ...input, metric: 'query_examples', dimension: 'scene3', name: 'Buy / 购买 / 推荐', mode: 'noactivity' }, data).status, 'unavailable');
});

test('missing dates and partial coverage are explicit', () => {
  assert.equal(analyzeQuery({ from: '2026-10-20', to: '2026-10-21' }, data).status, 'no_data');
  const result = analyzeQuery({ metric: 'bu', from: '2026-10-17', to: '2026-10-18' }, data);
  assert.equal(result.denominator, 10);
  assert.equal(result.coveredDays, 2);
});

test('rules-only activity counts are not exposed as verified noactivity metrics', () => {
  const history = { records: [{ date: '2026-10-18', scene_stats_status: 'rules_only',
    scene_dist_active_no_activity: { Buy: 3 }, scene3_dist_active_no_activity: { 'Buy / 商品': 3 } }] };
  for (const metric of ['scene', 'scene3']) {
    const result = analyzeQuery({ metric, mode: 'noactivity' }, history);
    assert.equal(result.status, 'unavailable');
    assert.equal(result.denominator, 0);
  }
});

test('assistant can read the same daily, channel, semantic scene and query-type trend as the dashboard', () => {
  const history = { records: [
    { date: '2026-10-17', total: 5, channel_dist: { 主动: 3, 被动: 2 }, scene_dist_semantic: { Buy: 3 }, daily_query_type: { '2026-10-17': { 主动: 3, 被动: 2 } } },
    { date: '2026-10-18', total: 7, channel_dist: { 主动: 4, 被动: 3 }, scene_dist_semantic: { Buy: 2, Member: 2 }, daily_query_type: { '2026-10-18': { 主动: 4, 被动: 3 } } },
  ] };
  assert.deepEqual(analyzeQuery({ metric: 'daily' }, history).rows.map(row => [row.date, row.count]), [['2026-10-17', 5], ['2026-10-18', 7]]);
  assert.deepEqual(analyzeQuery({ metric: 'channel' }, history).top, [{ name: '主动', count: 7 }, { name: '被动', count: 5 }]);
  assert.deepEqual(analyzeQuery({ metric: 'scene', mode: 'semantic' }, history).top, [{ name: 'Buy', count: 5 }, { name: 'Member', count: 2 }]);
  assert.deepEqual(analyzeQuery({ metric: 'query_type_trend' }, history).rows[1].counts, { 主动: 4, 被动: 3 });
});

test('hot query aggregates are labeled candidate-only across dates and incomplete activity trends fail closed', () => {
  const history = { records: [
    { date: '2026-10-17', hot_queries_top20: { active: [{ query: '签到', count: 3 }] }, daily_active_scene_no_activity: { '2026-10-17': { Member: 2 } }, scene_stats_status: 'ready' },
    { date: '2026-10-18', hot_queries_top20: { active: [{ query: '签到', count: 4 }] }, daily_active_scene_no_activity: { '2026-10-18': { Member: 3 } }, scene_stats_status: 'rules_only' },
  ] };
  const hot = analyzeQuery({ metric: 'hot', mode: 'active' }, history);
  assert.equal(hot.top[0].count, 7);
  assert.equal(hot.ranking, 'daily_top_candidates');
  assert.equal(hot.status, 'partial');
  const trend = analyzeQuery({ metric: 'activity_trend' }, history);
  assert.equal(trend.status, 'partial');
  assert.deepEqual(trend.rows, [{ date: '2026-10-17', counts: { Member: 2 } }]);
});
