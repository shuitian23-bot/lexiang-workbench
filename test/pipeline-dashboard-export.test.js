const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const { buildDashboardWorkbook } = require('../core/pipeline-dashboard-export');

test('dashboard Excel contains only selected days and their scene/source/terminal figures', () => {
  const records = [
    { date: '2026-11-13', total: 10, total_users: 4, total_sessions: 5, scene_dist_all: { Buy: 6, Member: 4 }, source_dist: { shop: 8 }, medium_dist: { PC: 9 } },
    { date: '2026-11-14', total: 20, total_users: 6, total_sessions: 8, scene_dist_all: { Buy: 7, Member: 13 }, source_dist: { shop: 12 }, medium_dist: { PC: 15 } },
  ];
  const buffer = buildDashboardWorkbook(records, { from: '2026-11-14', to: '2026-11-14' });
  const book = XLSX.read(buffer, { type: 'buffer' });
  assert.deepEqual(book.SheetNames, ['每日指标', '一级场景', '来源分布', '终端类型']);
  assert.deepEqual(XLSX.utils.sheet_to_json(book.Sheets['每日指标']), [{ 日期: '2026-11-14', 'Query 总数': 20, 总用户数: 6, 总对话数: 8 }]);
  assert.deepEqual(XLSX.utils.sheet_to_json(book.Sheets['一级场景']), [{ 日期: '2026-11-14', 场景: 'Buy', Query数: 7 }, { 日期: '2026-11-14', 场景: 'Member', Query数: 13 }]);
});

test('dashboard Excel rejects an empty or reversed date range', () => {
  assert.throws(() => buildDashboardWorkbook([], {}), /当前日期范围没有/);
  assert.throws(() => buildDashboardWorkbook([{ date: '2026-11-13' }], { from: '2026-11-14', to: '2026-11-13' }), /开始日期/);
});
