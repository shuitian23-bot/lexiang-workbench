import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeBuDistribution, mergeBuDetails, mergeQueryExamples } from '../src/views/dashboard/queryBuDashboard.js'

const records = [
  { date: '2026-10-17', bu_stats_status: 'ready', bu_dist_all: { SMB: 4, 消费: 1 },
    bu_dist_active: { SMB: 1 }, bu_dist_passive: { SMB: 3, 消费: 1 }, bu_eligible_count: 5 },
  { date: '2026-10-18', bu_stats_status: 'ready', bu_dist_all: { SMB: 2, 政企: 3 },
    bu_dist_active: { 政企: 2 }, bu_dist_passive: { SMB: 2, 政企: 1 }, bu_eligible_count: 5 }
]

test('BU distribution respects selected records and mode', () => {
  assert.deepEqual(mergeBuDistribution(records, 'all').distribution, { SMB: 6, 消费: 1, 政企: 3 })
  assert.deepEqual(mergeBuDistribution(records.slice(1), 'active').distribution, { 政企: 2 })
  assert.deepEqual(mergeBuDistribution(records, 'passive').distribution, { SMB: 5, 消费: 1, 政企: 1 })
})

test('BU distribution reports partial date coverage', () => {
  const result = mergeBuDistribution([...records, { date: '2026-10-19', total: 10 }], 'all')
  assert.equal(result.readyRecords, 2)
  assert.equal(result.missingRecords, 1)
  assert.equal(result.eligibleCount, 10)
})

test('Query examples respect date selection and BU mode', () => {
  const days = [
    { bu_details: { active: { 消费: { category_queries: { 笔记本: { 推荐电脑: 2 } } } } },
      scene_query_examples: { 'Buy / 商品 / 推荐': { 推荐电脑: 2 } } },
    { bu_details: { active: { 消费: { category_queries: { 笔记本: { 推荐电脑: 3, 购买电脑: 1 } } } } },
      scene_query_examples: { 'Buy / 商品 / 推荐': { 推荐电脑: 3 } } }
  ]
  assert.deepEqual(mergeBuDetails(days, 'active').消费.category_queries.笔记本, { 推荐电脑: 5, 购买电脑: 1 })
  assert.deepEqual(mergeQueryExamples(days.slice(1), 'scene_query_examples', 'Buy / 商品 / 推荐'), [{ query: '推荐电脑', count: 3 }])
})
