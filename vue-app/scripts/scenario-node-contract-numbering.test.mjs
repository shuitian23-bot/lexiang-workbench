import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import test, { after } from 'node:test'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createServer } from 'vite'

const host = createHttpServer()
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: { server: host } } })
const { default: Summary } = await server.ssrLoadModule('/src/views/agent/ScenarioNodeContractSummary.vue')
after(async () => { await server.close(); host.close() })

test('execution contracts show topology-based numbers when nodes are listed out of order', async () => {
  const steps = [
    { id: 'c', name: '分支二', predecessorIds: ['a'] },
    { id: 'a', name: '起点', predecessorIds: [] },
    { id: 'b', name: '分支一', predecessorIds: ['a'] }
  ]
  const html = await renderToString(createSSRApp({ render: () => h(Summary, { steps }) }))
  assert.match(html, /data-contract-node="c"[\s\S]*?节点 1\.1[\s\S]*?分支二/)
  assert.match(html, /data-contract-node="a"[\s\S]*?节点 1[\s\S]*?起点/)
  assert.match(html, /data-contract-node="b"[\s\S]*?节点 1\.2[\s\S]*?分支一/)
})
