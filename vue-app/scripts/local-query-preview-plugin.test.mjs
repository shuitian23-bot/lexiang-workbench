import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { localQueryPreviewPlugin } from './local-query-preview-plugin.mjs'

test('preview uploads a file, records the task, and downloads classified output and filtered dashboard Excel', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'query-preview-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const history = join(root, 'history.json')
  writeFileSync(history, JSON.stringify({ records: [{ date: '2026-11-13', total: 1 }, { date: '2026-11-14', total: 2 }] }))
  const plugin = localQueryPreviewPlugin({ historyFile: history, dataDir: root, classify: async (_input, outputDir) => {
    const output = join(outputDir, 'classified.csv')
    writeFileSync(output, 'user_question,scene,scene2,scene3\n想买电脑,Buy,产品导购,笔记本电脑\n')
    return { output, total: 1, taxonomy: 'scene/scene2/scene3' }
  } })
  let middleware
  plugin.configureServer({ middlewares: { use(fn) { middleware = fn } } })
  async function request(method, url, body = '', headers = {}) {
    const input = Readable.from([Buffer.from(body)])
    input.method = method
    input.url = url
    input.headers = { referer: 'http://localhost/admin-vue/pipeline/annotate?localQueryPreview=1', ...headers }
    return new Promise((resolve, reject) => {
      const chunks = []
      const response = { statusCode: 200, headers: {}, setHeader(name, value) { this.headers[name.toLowerCase()] = value }, end(data) { if (data) chunks.push(Buffer.from(data)); resolve({ status: this.statusCode, headers: this.headers, body: Buffer.concat(chunks), json() { return JSON.parse(this.body.toString()) } }) } }
      try { middleware(input, response, () => reject(new Error('preview route not handled'))) } catch (error) { reject(error) }
    })
  }
  const boundary = 'test-boundary'
  const body = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="input.csv"\r\nContent-Type: text/csv\r\n\r\nuser_question\n想买电脑\n\r\n--${boundary}--\r\n`
  const uploaded = await request('POST', '/api/pipeline/classify', body, { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': Buffer.byteLength(body) })
  assert.equal(uploaded.status, 200)
  const { task_id } = uploaded.json()
  assert.ok(task_id)
  let task
  for (let i = 0; i < 20; i++) {
    task = (await request('GET', `/api/pipeline/classify/${task_id}`)).json()
    if (task.status !== 'running') break
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.equal(task.status, 'done')
  assert.equal(task.result.taxonomy, 'scene/scene2/scene3')
  const tasks = (await request('GET', '/api/pipeline/classify/tasks')).json()
  assert.equal(tasks.count, 1)
  const classified = await request('GET', `/api/pipeline/classify/${task_id}/download`)
  assert.equal(classified.status, 200)
  assert.match(classified.body.toString(), /Buy,产品导购,笔记本电脑/)
  const dashboard = await request('GET', '/api/pipeline/download?type=dashboard&from=2026-11-14&to=2026-11-14&localQueryPreview=1')
  assert.equal(dashboard.status, 200)
  assert.match(dashboard.headers['content-type'], /spreadsheetml/)
  assert.ok(dashboard.body.byteLength > 1000)
  assert.match(readFileSync(join(root, 'tasks.json'), 'utf8'), new RegExp(task_id))
})
