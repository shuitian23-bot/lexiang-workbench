const test = require('node:test');
const assert = require('node:assert/strict');
const skill = require('../skills/quality_analysis');

const history = { version: 'quality-v1', daily: [
  { date: '2026-11-13', native_active_queries: 100, native_thumbdown_cases: 4, osat: 80 },
  { date: '2026-11-14', native_active_queries: 300, native_thumbdown_cases: 6, osat: 82 },
] };

test('quality skill uses real daily numerators and denominators over selected dates', () => {
  const result = skill.analyzeQuality({ metric: 'indicator', indicator: 'native_thumbdown_rate', from: '2026-11-13', to: '2026-11-14' }, history);
  assert.equal(result.status, 'ready');
  assert.equal(result.numerator, 10);
  assert.equal(result.denominator, 400);
  assert.equal(result.value, 0.025);
  assert.equal(result.version, 'quality-v1');
  assert.deepEqual(skill.analyzeQuality({ metric: 'trend', indicator: 'native_thumbdown_rate' }, history).rows.map(row => row.value), [0.04, 0.02]);
});

test('quality skill never substitutes front-end demo data or invents case detail', async () => {
  const old = process.env.QUALITY_ANALYSIS_STATS_FILE;
  process.env.QUALITY_ANALYSIS_STATS_FILE = '__no_quality_source__.json';
  try { assert.equal((await skill.execute({ metric: 'indicator', indicator: 'osat' })).status, 'unavailable'); }
  finally { if (old === undefined) delete process.env.QUALITY_ANALYSIS_STATS_FILE; else process.env.QUALITY_ANALYSIS_STATS_FILE = old; }
  assert.equal(skill.analyzeQuality({ metric: 'cases' }, history).status, 'unavailable');
});
