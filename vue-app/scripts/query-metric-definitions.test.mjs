import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { QUERY_METRIC_DEFINITIONS } from '../src/views/dashboard/queryMetricDefinitions.js'

test('every Query analysis metric has a hover definition', () => {
  const template = readFileSync(new URL('../src/views/dashboard/PipelineAnnotateView.vue', import.meta.url), 'utf8')
  const keys = [...template.matchAll(/<QueryMetricHelp metric="([^"]+)"/g)].map(match => match[1])
  assert.equal(keys.length, 23)
  assert.equal(new Set(keys).size, keys.length)
  assert.deepEqual(new Set(keys), new Set(Object.keys(QUERY_METRIC_DEFINITIONS)))
  for (const key of keys) assert.ok(QUERY_METRIC_DEFINITIONS[key].length >= 20, key)
})

test('definitions explain business counting rules', () => {
  assert.match(QUERY_METRIC_DEFINITIONS.users, /按 UID 去重/)
  assert.match(QUERY_METRIC_DEFINITIONS.sessions, /按对话 ID 去重/)
  assert.match(QUERY_METRIC_DEFINITIONS.interaction, /过滤后 Query 数÷同期独立用户数/)
  assert.match(QUERY_METRIC_DEFINITIONS.sceneAll, /场景占比＝/)
  assert.match(QUERY_METRIC_DEFINITIONS.hot, /按相同问题合并次数/)
  assert.match(QUERY_METRIC_DEFINITIONS.keyword, /完整明细.*原文.*出现次数/)
  for (const definition of Object.values(QUERY_METRIC_DEFINITIONS)) {
    assert.doesNotMatch(definition, /暂缺|缺失时显示|接入后|待复算|模拟拆分/)
  }
})
