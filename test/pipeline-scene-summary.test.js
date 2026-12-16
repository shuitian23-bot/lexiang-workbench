const assert = require('node:assert/strict');
const test = require('node:test');
const { summarizeSceneRecords } = require('../core/pipeline-scene-summary');

test('summary merges all three final scene levels and reports missing days', () => {
  const summary = summarizeSceneRecords([
    {
      scene_stats_status: 'ready',
      scene_dist_all: { 'Buy 产品购买与采购': 2 },
      scene2_dist_active_no_activity: { 'Buy 产品购买与采购 / 优惠促销': 1 },
      scene3_dist_active_no_activity: { 'Buy 产品购买与采购 / 优惠促销 / 促销活动': 1 },
      activity_query_summary: { excluded_resource: 1, excluded_static_rule: 0 }
    },
    { tag_dist_all: { 电商: 8 } }
  ]);
  assert.equal(summary.status, 'partial');
  assert.equal(summary.ready_days, 1);
  assert.equal(summary.missing_days, 1);
  assert.deepEqual(summary.scene_dist_all, { 'Buy 产品购买与采购': 2 });
  assert.deepEqual(summary.scene2_dist_active_no_activity, { 'Buy 产品购买与采购 / 优惠促销': 1 });
  assert.deepEqual(summary.scene3_dist_active_no_activity, { 'Buy 产品购买与采购 / 优惠促销 / 促销活动': 1 });
  assert.equal(summary.activity_query_summary.excluded_resource, 1);
});

test('legacy-only records are unavailable rather than mapped from tag', () => {
  const summary = summarizeSceneRecords([{ tag_dist_all: { 电商: 8 } }]);
  assert.equal(summary.status, 'unavailable');
  assert.deepEqual(summary.scene_dist_all, {});
});

test('classified imports expose overall scenes while activity remains pending', () => {
  const summary = summarizeSceneRecords([{
    scene_stats_status: 'overall_ready', scene_dist_all: { 'Buy 产品购买与采购': 3 },
    scene_dist_semantic: { 'Buy 产品购买与采购': 1 }
  }]);
  assert.equal(summary.status, 'overall_ready');
  assert.equal(summary.ready_days, 1);
  assert.equal(summary.activity_ready_days, 0);
  assert.deepEqual(summary.scene_dist_all, { 'Buy 产品购买与采购': 3 });
  assert.deepEqual(summary.scene_dist_active_no_activity, {});
});
