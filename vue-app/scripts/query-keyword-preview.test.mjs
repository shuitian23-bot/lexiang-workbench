import test from 'node:test'
import assert from 'node:assert/strict'
import { createKeywordQueryPreview } from '../src/views/dashboard/queryKeywordPreview.js'

test('keyword preview is clearly synthetic and internally consistent', () => {
  const result = createKeywordQueryPreview()
  assert.equal(result.mock, true)
  assert.equal(result.keyword, '乐豆')
  assert.equal(result.top_queries.length, 10)
  assert.equal(result.distinct_queries, result.top_queries.length)
  assert.equal(result.matched_count, result.top_queries.reduce((sum, row) => sum + row.count, 0))
  assert.ok(result.top_queries.every(row => row.query.includes(result.keyword)))
  assert.deepEqual([...result.top_queries].sort((a, b) => b.count - a.count), result.top_queries)
})
