import assert from 'node:assert/strict'
import test from 'node:test'
import { getUsageRankings } from '../src/domain/usageRankings.js'

const row = (id, calls, successRate = 1) => ({ id, name: id, creator: `creator-${id}`, calls, successRate })
const ids = rows => rows.map(item => item.id)

test('orders by success rate first and calls second', () => {
  const result = getUsageRankings([row('few', 1), row('more', 3), row('lowest-rate', 5, 0.8), row('next-rate', 9, 0.9)])
  assert.deepEqual(ids(result.successRate), ['lowest-rate', 'next-rate', 'few', 'more'])
})

test('returns all eligible Skills when fewer than ten are available', () => {
  const result = getUsageRankings([row('zero', 0), row('equal-a', 2), row('equal-b', 2), row('above', 4)])
  assert.deepEqual(ids(result.successRate), ['equal-a', 'equal-b', 'above'])
  for (const rows of [[], [row('single', 4)], [row('a', 4), row('b', 4), row('c', 4)]]) {
    const ranked = getUsageRankings(rows)
    assert.deepEqual(ids(ranked.successRate), ids(rows))
  }
})

test('missing and invalid calls are excluded rather than silently counted as zero', () => {
  const result = getUsageRankings([
    row('missing', null), row('undefined', undefined), row('nan', NaN), row('infinite', Infinity),
    row('negative', -1), row('string', '4'), row('two', 2), row('four', 4), row('six', 6),
  ])
  assert.deepEqual(ids(result.calls), ['six', 'four', 'two'])
  assert.deepEqual(ids(result.successRate), ['two', 'four', 'six'])
  const empty = getUsageRankings([row('missing', null), row('invalid', Infinity)])
  assert.deepEqual(empty.calls, [])
  assert.deepEqual(empty.successRate, [])
})

test('excludes zero-call Skills and includes actual calls with zero success', () => {
  const result = getUsageRankings([row('zero-a', 0), row('zero-b', 0), row('two', 2, 0), row('four', 4, 1)])
  assert.deepEqual(ids(result.calls), ['four', 'two'])
  assert.deepEqual(ids(result.successRate), ['two', 'four'])
  assert.equal(result.successRate[0].successRate, 0)
  const zeros = getUsageRankings([row('a', 0), row('b', 0)])
  assert.deepEqual(zeros.calls, [])
  assert.deepEqual(zeros.successRate, [])
})

test('excludes missing or invalid success rates from the success ranking', () => {
  const missing = getUsageRankings([row('one', 1, 1), row('two', 2, 0.9), row('high-missing', 100, null)])
  assert.deepEqual(ids(missing.successRate), ['two', 'one'])
  assert.equal(missing.calls[0].id, 'high-missing')
  const invalidRates = getUsageRankings([
    ...Array.from({ length: 6 }, (_, index) => row(`zero-${index}`, 0, null)),
    row('negative-rate', 2, -0.1), row('over-one', 3, 1.1), row('nan', 4, NaN),
    row('infinite', 5, Infinity), row('string', 6, '1'), row('valid', 7, 0.5),
  ])
  assert.deepEqual(ids(invalidRates.successRate), ['valid'])
})

test('takes the ten lowest eligible success rates and keeps call-count ranking and ties stable', () => {
  const rows = [
    ...Array.from({ length: 14 }, (_, index) => row(`zero-${index}`, 0, null)),
    row('z', 40, 0.95), row('c', 30, 0.9), row('b', 30, 0.9), row('a', 25, 0.9),
    row('d', 20, 0.9), row('e', 19, 0.9), row('f', 50, 0.8), row('g', 60, 0.7),
    row('h', 70, 0.65), row('i', 80, 0.6), row('j', 90, 0.55), row('k', 100, 0.5),
  ]
  const before = structuredClone(rows)
  rows.forEach(Object.freeze)
  Object.freeze(rows)
  const result = getUsageRankings(rows)
  assert.deepEqual(ids(result.calls), ['k', 'j', 'i', 'h', 'g', 'f', 'z', 'b', 'c', 'a'])
  assert.deepEqual(ids(result.successRate), ['k', 'j', 'i', 'h', 'g', 'f', 'e', 'd', 'a', 'b'])
  assert.equal(result.calls[0].creator, 'creator-k')
  assert.deepEqual(rows, before)
})

test('chooses the ten fewest calls when every eligible rate is the same', () => {
  const rows = Array.from({ length: 25 }, (_, index) => row(`skill-${index + 1}`, index + 1))
  const result = getUsageRankings(rows)
  assert.deepEqual(ids(result.successRate), ids(rows.slice(0, 10)))
})

test('applies the Top 10 cutoff after sorting every valid Skill by rate and calls', () => {
  const highRates = Array.from({ length: 10 }, (_, index) => row(`high-${index}`, index + 4, 1))
  const midRates = Array.from({ length: 8 }, (_, index) => row(`mid-${index}`, 3, 0.5))
  const result = getUsageRankings([
    ...highRates, ...midRates, row('zero-calls', 0, 0), row('missing-rate', 2, null),
    row('zero-success', 1, 0), row('low-rate', 2, 0.1),
  ])
  assert.deepEqual(ids(result.successRate), ['zero-success', 'low-rate', ...ids(midRates)])
})
