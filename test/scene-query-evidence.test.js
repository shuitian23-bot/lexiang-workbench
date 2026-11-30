const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveScenePath, sceneQueryRequest, keywordQueryRequest, searchKeywordQueries } = require('../skills/query_analysis');

test('keyword search accepts all indexed dates and requires a real keyword', async () => {
  assert.deepEqual(keywordQueryRequest({ keyword: ' 乐豆 ' }), { keyword: '乐豆', mode: 'all' });
  assert.throws(() => keywordQueryRequest({ keyword: '  ' }), /关键词/);
  assert.throws(() => keywordQueryRequest({ keyword: '乐豆', from: '2026-11-15', to: '2026-11-13' }), /日期/);
  const previous = process.env.QUERY_ANALYSIS_DETAIL_DB;
  process.env.QUERY_ANALYSIS_DETAIL_DB = '__missing_keyword_index__.sqlite';
  try {
    assert.equal((await searchKeywordQueries({ keyword: '乐豆' })).status, 'unavailable');
  } finally {
    if (previous === undefined) delete process.env.QUERY_ANALYSIS_DETAIL_DB;
    else process.env.QUERY_ANALYSIS_DETAIL_DB = previous;
  }
});

test('scene labels resolve only to an unambiguous final scene path', () => {
  const labels = ['Solution 方案咨询与交付 / 方案咨询 / 项目咨询', 'Buy 产品购买与采购 / 商品咨询 / 产品咨询'];
  assert.equal(resolveScenePath('咨询', labels), null);
  assert.equal(resolveScenePath(labels[0], labels), labels[0]);
  assert.equal(resolveScenePath('Solution 方案咨询与交付', labels), 'Solution 方案咨询与交付');
});

test('scene query request carries dates, final scene path and mode', () => {
  assert.deepEqual(sceneQueryRequest({ from: '2026-11-13', to: '2026-11-15', scene: 'Solution 方案咨询与交付', mode: 'active', limit: 20 }),
    { from: '2026-11-13', to: '2026-11-15', scene: 'Solution 方案咨询与交付', mode: 'active', limit: 20, offset: 0 });
  assert.throws(() => sceneQueryRequest({ from: '2026-11-15', to: '2026-11-13', scene: 'x' }), /日期/);
});
