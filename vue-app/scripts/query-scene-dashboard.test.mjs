import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeSceneDistribution, clearEmptyDashboardView, activityTrendReadiness } from '../src/views/dashboard/querySceneDashboard.js'

test('overall scene distribution uses only ready scene records', () => {
  const records = [
    { scene_stats_status: 'ready', scene_dist_all: { 'Buy 产品购买与采购': 2, 'Support 售后服务与支持': 1 }, tag_dist_all: { 电商: 99 } },
    { scene_stats_status: 'missing_scene_columns', tag_dist_all: { 电商: 8 } },
    { scene_stats_status: 'ready', scene_dist_all: { 'Buy 产品购买与采购': 3, 'Member 客户权益与体验': 2 } }
  ]
  assert.deepEqual(mergeSceneDistribution(records, 'scene_dist_all'), {
    distribution: { 'Buy 产品购买与采购': 5, 'Support 售后服务与支持': 1, 'Member 客户权益与体验': 2 },
    readyRecords: 2,
    missingRecords: 1
  })
})

test('legacy history does not become five-scene data', () => {
  assert.deepEqual(mergeSceneDistribution([{ tag_dist_all: { 电商: 20 } }], 'scene_dist_all'), {
    distribution: {}, readyRecords: 0, missingRecords: 1
  })
})

test('imported five-scene history unlocks overall views but not activity exclusion', () => {
  const records = [{ scene_stats_status: 'overall_ready', scene_dist_all: { 'Buy 产品购买与采购': 7 }, scene_dist_semantic: { 'Buy 产品购买与采购': 2 } }]
  assert.equal(mergeSceneDistribution(records, 'scene_dist_all').readyRecords, 1)
  assert.equal(mergeSceneDistribution(records, 'scene_dist_semantic').distribution['Buy 产品购买与采购'], 2)
  assert.equal(mergeSceneDistribution(records, 'scene_dist_active_no_activity').readyRecords, 0)
})

test('rules-only history never unlocks formal activity-excluded distributions', () => {
  const record = { scene_stats_status: 'rules_only', scene_dist_all: { Buy: 3 }, scene_dist_active_no_activity: { Buy: 2 }, scene3_dist_active_no_activity: { 'Buy / 商品': 2 } }
  assert.equal(mergeSceneDistribution([record], 'scene_dist_all').readyRecords, 1)
  assert.equal(mergeSceneDistribution([record], 'scene_dist_active_no_activity').readyRecords, 0)
  assert.equal(mergeSceneDistribution([record], 'scene3_dist_active_no_activity').readyRecords, 0)
})

test('empty period clears stale hot queries and every chart', () => {
  const hot = { innerHTML: '<tr>old query</tr>' }
  const charts = { one: { clear() { this.cleared = true } }, two: { clear() { this.cleared = true } } }
  clearEmptyDashboardView({ getElementById: id => id === 'hot-table-body' ? hot : null }, charts)
  assert.equal(hot.innerHTML, '')
  assert.equal(charts.one.cleared, true)
  assert.equal(charts.two.cleared, true)
})

test('activity trend requires complete coverage of its own date range', () => {
  assert.match(activityTrendReadiness([{ scene_stats_status: 'ready', daily_active_scene_no_activity: { '2026-10-17': { Buy: 2 } } }, { scene_stats_status: 'rules_only', daily_active_scene_no_activity: { '2026-10-18': { Buy: 1 } } }]), /未就绪/)
  assert.equal(activityTrendReadiness([{ scene_stats_status: 'ready', daily_active_scene_no_activity: { '2026-10-17': { Buy: 2 } } }]), '')
  assert.match(activityTrendReadiness([{ scene_stats_status: 'ready', daily_active_scene_no_activity: {} }]), /没有/)
})
