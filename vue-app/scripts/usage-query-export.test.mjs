import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canDownloadQueries, queryFile } from '../src/domain/usageQueryExport.js'
import { getUsageReport } from '../src/domain/usageDashboard.js'

const range = { startDate: '2026-11-27', endDate: '2026-12-03', sandbox: false, source: 'daily' }
const signal = new AbortController().signal

test('overview uses the dashboard scope, personal preview guard and the existing date validity', () => {
  const view = readFileSync(new URL('../src/views/agent/UsageDashboardView.vue', import.meta.url), 'utf8')
  assert.match(view, /canEnter\.value && allowGlobal\.value && !isPreview\.value\s*&& !accessLoading\.value && tab\.value === 'overview'/)
  assert.match(view, /useUsageQueryExport\(queryExportEligible, source, startDate, endDate, dateError\)/)
  assert.match(view, /v-if="showQueryExport"[^>]+:disabled="!!dateError \|\| exportingQueries"/)
  const code = readFileSync(new URL('../src/composables/useUsageQueryExport.ts', import.meta.url), 'utf8')
  assert.match(code, /watch\(\[source, startDate, endDate\], cancel/)
  assert.match(code, /request\.signal\.aborted \|\| !ready\.value/)
  assert.match(code, /URL\.revokeObjectURL/)
})

test('server verifies permission, requests include only dates and cannot reuse cached CSV', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url)
    assert.equal(options.signal, signal)
    assert.equal(options.credentials, 'same-origin')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    return url.endsWith('/access') ? Response.json({ canExport: true })
      : new Response('header\r\nquery', { headers: { 'content-type': 'text/csv; charset=utf-8' } })
  })
  assert.equal(await canDownloadQueries(false, signal), true)
  const file = await queryFile(range, signal)
  assert.equal(file.name, 'Query明细_2026-11-27_2026-12-03.csv')
  assert.equal(await file.blob.text(), 'header\r\nquery')
  assert.deepEqual(calls, ['/api/harness/usage-queries/access', '/api/harness/usage-queries/export?startDate=2026-11-27&endDate=2026-12-03'])
})

test('deny on stale permission, no downloads for empty, excessive, failed or HTML fallback responses', async t => {
  let response
  t.mock.method(globalThis, 'fetch', async () => response)
  for (const status of [401, 403]) {
    response = new Response(null, { status })
    assert.equal(await canDownloadQueries(false, signal), false)
    assert.equal((await queryFile(range, signal)).denied, true)
  }
  for (const status of [204, 413]) {
    response = new Response(null, { status })
    const file = await queryFile(range, signal)
    assert.ok(file.message && !file.blob)
  }
  for (response of [new Response(null, { status: 503 }), new Response('<html/>'), new Response(null, { headers: { 'content-type': 'text/csv' } })]) {
    await assert.rejects(queryFile(range, signal))
  }
})

test('isolated and sample downloads are labelled, do not fetch and respect inclusive periods', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('no live traffic'))
  assert.equal(await canDownloadQueries(true, signal), true)
  for (const options of [{ ...range, sandbox: true }, { ...range, source: 'sample', startDate: '2026-11-01', endDate: '2026-11-04' }]) {
    const { blob, name } = await queryFile(options, signal)
    assert.match(name, /_模拟_/)
    const csv = Buffer.from(await blob.arrayBuffer()).toString('utf8')
    assert.ok(csv.startsWith('\uFEFF提问时间'))
    const rows = csv.trim().split('\r\n').slice(1)
    assert.equal(rows.length, options.sandbox ? 21 : getUsageReport(options).summary.queries)
    assert.equal(rows[0].slice(0, 10), options.startDate)
    assert.equal(rows.at(-1).slice(0, 10), options.endDate)
    assert.equal(new Set(rows.map(row => row.split(',')[1])).size, rows.length)
    assert.ok(rows.every(row => row.endsWith(',模拟') && !row.includes('sample-user-')))
  }
})
