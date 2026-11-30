import assert from 'node:assert/strict'
import test from 'node:test'
import { rollingDistinctCount } from '../src/views/dashboard/rollingIdentityCounts.js'

const records = [
  { date: '2026-10-16', total_users: 1, total_sessions: 1 },
  { date: '2026-10-17', total_users: 1, total_sessions: 2 },
  { date: '2026-10-18', total_users: 1, total_sessions: 2 }
]
const index = { dates: records.map(row => row.date), users: [[1, 2, 2], [0, 1, 2], [0, 0, 1]], sessions: [[1, 3, 4], [0, 2, 3], [0, 0, 2]] }

test('range counts use cross-day distinct values', () => {
  assert.equal(rollingDistinctCount(records, index, 'users'), 2)
  assert.equal(rollingDistinctCount(records, index, 'sessions'), 4)
  assert.equal(rollingDistinctCount(records.slice(1), index, 'sessions'), 3)
})

test('one day uses its exact daily count, including older history', () => {
  assert.equal(rollingDistinctCount([records[0]], null, 'users'), 1)
})

test('multi-day ranges without full detail coverage stay unavailable', () => {
  assert.equal(rollingDistinctCount([records[0], { date: '2026-10-19', total_users: 1 }], index, 'users'), null)
  assert.equal(rollingDistinctCount([records[0], records[2]], index, 'users'), null)
})
