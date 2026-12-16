import assert from 'node:assert/strict'
import test from 'node:test'
import { localQueryPreviewPlugin } from './local-query-preview-plugin.mjs'

test('serves existing history only for explicitly requested local Query preview', async () => {
  let handler
  localQueryPreviewPlugin().configureServer({ middlewares: { use(fn) { handler = fn } } })
  let output = ''
  const response = { setHeader() {}, end(value) { output = value } }
  await handler({ method: 'GET', url: '/api/pipeline/stats/history?localQueryPreview=1', headers: {} }, response, () => { throw new Error('unexpected proxy') })
  const history = JSON.parse(output)
  assert.ok(history.records.length > 0)
  let forwarded = false
  await handler({ method: 'GET', url: '/api/pipeline/stats/history', headers: {} }, response, () => { forwarded = true })
  assert.equal(forwarded, true)
})

test('local keyword preview reports missing detail index without proxying', async () => {
  let handler
  localQueryPreviewPlugin().configureServer({ middlewares: { use(fn) { handler = fn } } })
  const previous = process.env.QUERY_ANALYSIS_DETAIL_DB
  process.env.QUERY_ANALYSIS_DETAIL_DB = '__missing_keyword_index__.sqlite'
  try {
    let output = ''
    const response = { setHeader() {}, end(value) { output = value } }
    await handler({ method: 'GET', url: '/api/pipeline/stats/query-search?localQueryPreview=1&keyword=%E4%B9%90%E8%B1%86', headers: {} }, response, () => { throw new Error('unexpected proxy') })
    assert.equal(response.statusCode, 200)
    assert.equal(JSON.parse(output).status, 'unavailable')
  } finally {
    if (previous === undefined) delete process.env.QUERY_ANALYSIS_DETAIL_DB
    else process.env.QUERY_ANALYSIS_DETAIL_DB = previous
  }
})

test('local task monitor labels the missing scheduler connection', async () => {
  let handler
  localQueryPreviewPlugin().configureServer({ middlewares: { use(fn) { handler = fn } } })
  let output = ''
  const response = { setHeader() {}, end(value) { output = value } }
  await handler({ method: 'GET', url: '/api/pipeline/jobs?localQueryPreview=1', headers: {} }, response, () => { throw new Error('unexpected proxy') })
  const status = JSON.parse(output)
  assert.equal(status.connected, false)
  assert.match(status.message, /未接入/)
  assert.deepEqual(status.runs, [])
})
