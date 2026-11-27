import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { createRenderer, h, nextTick } from 'vue'
import { createPinia } from 'pinia'

const saved = Object.fromEntries(['window', 'document', 'localStorage'].map(key => [key, globalThis[key]]))
const entries = new Map()
const listeners = new Set()
const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)), removeItem: key => entries.delete(key) }
const windowHost = {
  localStorage: storage, innerWidth: 1600, location: { origin: 'http://compact.test' },
  addEventListener(type, listener) { if (type === 'resize') listeners.add(listener) },
  removeEventListener(type, listener) { if (type === 'resize') listeners.delete(listener) }
}
globalThis.localStorage = storage
globalThis.window = windowHost
globalThis.document = { documentElement: { classList: { add() {}, remove() {} } }, body: { classList: { add() {}, remove() {} } } }
const host = createHttpServer()
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: { server: host } } })
const { useAppStore } = await server.ssrLoadModule('/src/stores/app.ts')
const { useAIStore } = await server.ssrLoadModule('/src/stores/ai.ts')
const { useCompactWorkbenchLayout } = await server.ssrLoadModule('/src/composables/useCompactWorkbenchLayout.ts')
after(async () => {
  await server.close(); host.close()
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete globalThis[key]
    else globalThis[key] = value
  }
})

const renderer = createRenderer({
  createElement: tag => ({ tag, children: [] }), createText: text => ({ text }), createComment: text => ({ text }),
  insert: (child, parent) => parent.children.push(child), remove() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null, patchProp() {}
})
function mount(width, { sidebarCollapsed = false, aiOpen = true } = {}) {
  assert.equal(typeof useCompactWorkbenchLayout, 'function', 'compact shell lifecycle must be implemented')
  entries.clear(); windowHost.innerWidth = width
  const pinia = createPinia()
  const app = useAppStore(pinia); const ai = useAIStore(pinia)
  app.setSidebarCollapsed(sidebarCollapsed)
  ai.open = aiOpen
  ai.inputText = '保留当前草稿'
  ai.messages = [{ id: 'keep-message', role: 'user', content: '保留当前对话' }]
  ai.attachedFiles = [{ name: 'keep.txt', text: 'attachment content' }]
  const node = renderer.createApp({ setup() { useCompactWorkbenchLayout(); return () => h('div') } })
  node.use(pinia).mount({ children: [] })
  return { app, ai, node }
}
async function resize(width) {
  windowHost.innerWidth = width
  for (const listener of [...listeners]) listener()
  await nextTick()
}

test('small-window entry collapses both panels without changing sidebar preference or conversation', () => {
  const { app, ai, node } = mount(1095)
  try {
    assert.equal(app.sidebarCollapsed, true)
    assert.equal(ai.open, false)
    assert.equal(storage.getItem('leai.sidebar.collapsed'), '0')
    assert.equal(ai.inputText, '保留当前草稿')
    assert.equal(ai.messages[0].id, 'keep-message')
    assert.equal(ai.attachedFiles[0].name, 'keep.txt')
  } finally { node.unmount() }
})

test('desktop entry keeps existing panel state at the 1280px boundary', () => {
  const { app, ai, node } = mount(1280)
  try { assert.equal(app.sidebarCollapsed, false); assert.equal(ai.open, true) } finally { node.unmount() }
})

test('real narrowing below 1280 collapses both panels and preserves a manual collapse preference', async () => {
  const { app, ai, node } = mount(1600, { sidebarCollapsed: true })
  try {
    await resize(1280); assert.equal(ai.open, true)
    app.setSidebarCollapsed(false, { persist: false })
    await resize(1279)
    assert.equal(app.sidebarCollapsed, true); assert.equal(ai.open, false)
    assert.equal(storage.getItem('leai.sidebar.collapsed'), '1')
  } finally { node.unmount() }
})

test('manual reopening survives synthetic same-width resize and growing, but later narrowing closes it', async () => {
  const { ai, node } = mount(1095)
  try {
    ai.open = true
    await resize(1095); await resize(1095)
    assert.equal(ai.open, true)
    await resize(1170); assert.equal(ai.open, true)
    await resize(1050); assert.equal(ai.open, false)
    await resize(1600); assert.equal(ai.open, false)
  } finally { node.unmount() }
})

test('unmount removes viewport listeners and leaves later panel state untouched', async () => {
  const { app, ai, node } = mount(1600)
  assert.equal(listeners.size, 1)
  node.unmount(); assert.equal(listeners.size, 0)
  await resize(900)
  assert.equal(app.sidebarCollapsed, false); assert.equal(ai.open, true)
})

test('an expanded workspace survives genuine narrowing without changing draft or remembered side width', async () => {
  const { app, ai, node } = mount(1600)
  try {
    ai.panelWidth = 447
    ai.setWorkspaceExpanded(true)
    await resize(1095)
    assert.equal(app.sidebarCollapsed, true)
    assert.equal(ai.open, true)
    assert.equal(ai.workspaceExpanded, true)
    assert.equal(ai.panelWidth, 447)
    assert.equal(ai.inputText, '保留当前草稿')
    ai.setWorkspaceExpanded(false)
    await resize(1050)
    assert.equal(ai.open, false)
  } finally { node.unmount() }
})
