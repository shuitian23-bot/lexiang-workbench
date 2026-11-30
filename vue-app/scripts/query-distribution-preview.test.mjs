import assert from 'node:assert/strict'
import test from 'node:test'
import { distributionForMode } from '../src/views/dashboard/queryDistributionPreview.js'

test('historic overall values are kept and real active/passive add up', () => {
  const records = [{ total: 10, source_dist: { 'shop.': 7, 'b.': 3 }, source_dist_active: { 'shop.': 2, 'b.': 1 } }]
  const overall = distributionForMode(records, 'source', 'all')
  const active = distributionForMode(records, 'source', 'active')
  const passive = distributionForMode(records, 'source', 'passive')
  assert.deepEqual(overall, { distribution: { 'shop.': 7, 'b.': 3 }, mock: false })
  assert.deepEqual(active, { distribution: { 'shop.': 2, 'b.': 1 }, mock: false })
  assert.deepEqual(passive, { distribution: { 'shop.': 5, 'b.': 2 }, mock: false })
})

test('missing split is marked as example and uses the channel share', () => {
  const records = [{ total: 10, channel_dist: { 主动: 4, 被动: 6 }, medium_dist: { PC: 8, APP: 2 } }]
  assert.deepEqual(distributionForMode(records, 'medium', 'active'), { distribution: { PC: 3, APP: 1 }, mock: true })
  assert.deepEqual(distributionForMode(records, 'medium', 'passive'), { distribution: { PC: 5, APP: 1 }, mock: true })
})

test('missing source field receives labeled example data', () => {
  const records = [{ total: 100, channel_dist: { 主动: 30, 被动: 70 } }]
  const overall = distributionForMode(records, 'source', 'all')
  const active = distributionForMode(records, 'source', 'active')
  const passive = distributionForMode(records, 'source', 'passive')
  assert.equal(overall.mock, true)
  assert.equal(Object.values(overall.distribution).reduce((a, b) => a + b, 0), 100)
  for (const name of Object.keys(overall.distribution)) {
    assert.equal(active.distribution[name] + passive.distribution[name], overall.distribution[name])
  }
})
