import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { createRenderer, createSSRApp, h, nextTick, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'

const saved = Object.fromEntries(['window', 'document', 'localStorage', 'ResizeObserver'].map(key => [key, globalThis[key]]))
const entries = new Map()
const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)), removeItem: key => entries.delete(key) }
function classes() {
  const values = new Set()
  return { contains: value => values.has(value), add: value => values.add(value), remove: (...items) => items.forEach(item => values.delete(item)), toggle(value, force) { if (force) values.add(value); else values.delete(value) } }
}
function style() {
  const values = new Map()
  return { setProperty: (key, value) => values.set(key, value), removeProperty: key => values.delete(key), getPropertyValue: key => values.get(key) || '' }
}
globalThis.localStorage = storage
const listeners = new Map()
const animationFrames = new Map()
let frameSequence = 0
globalThis.window = {
  localStorage: storage, innerWidth: 1600, innerHeight: 900, location: { origin: 'http://workspace.test' },
  addEventListener(type, listener) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(listener) },
  removeEventListener(type, listener) { listeners.get(type)?.delete(listener) },
  requestAnimationFrame(callback) { const id = ++frameSequence; animationFrames.set(id, callback); return id },
  cancelAnimationFrame(id) { animationFrames.delete(id) }
}
let mainLeft = 168
let topbarBottom = 56
let visibleDialogs = []
let observer
const main = { getBoundingClientRect: () => ({ left: mainLeft }) }
const topbar = { getBoundingClientRect: () => ({ bottom: topbarBottom }) }
globalThis.document = {
  documentElement: { classList: classes() }, body: { classList: classes(), style: style() },
  getElementById: id => id === 'main-area' ? main : null,
  querySelector: selector => selector === '#main-area .topbar' ? topbar : null,
  querySelectorAll: () => visibleDialogs
}
globalThis.ResizeObserver = class {
  targets = new Set()
  constructor(callback) { this.callback = callback; observer = this }
  observe(target) { this.targets.add(target) }
  disconnect() { this.targets.clear() }
}
const host = createHttpServer()
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: { server: host } } })
const { useAIStore } = await server.ssrLoadModule('/src/stores/ai.ts')
const { useAppStore } = await server.ssrLoadModule('/src/stores/app.ts')
const { useAiPanelLayout } = await server.ssrLoadModule('/src/composables/useAiPanelLayout.ts')
const { default: AgentPanelHeader } = await server.ssrLoadModule('/src/components/agent/AgentPanelHeader.vue')
const workspaceModule = '/src/composables/useAiWorkspaceExpansion.ts'
const { useAiWorkspaceExpansion } = existsSync(fileURLToPath(new URL(`..${workspaceModule}`, import.meta.url)))
  ? await server.ssrLoadModule(workspaceModule) : {}
after(async () => {
  await server.close(); host.close()
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete globalThis[key]
    else globalThis[key] = value
  }
})

function stores() {
  entries.clear()
  const pinia = createPinia()
  const app = useAppStore(pinia)
  const ai = useAIStore(pinia)
  app.user = 'workspace-editor'
  return { ai, app, pinia }
}
function open(ai) {
  ai.toggleOpen(true)
  if (ai.usageNoticeOpen) ai.acceptUsageNotice()
  assert.equal(ai.open, true)
}
function expand(ai) {
  assert.equal(typeof ai.setWorkspaceExpanded, 'function', 'workspace presentation must be separate from remembered side width')
  ai.setWorkspaceExpanded(true)
}

test('a closed assistant cannot expand or bypass the existing usage confirmation', () => {
  const { ai } = stores()
  expand(ai)
  assert.equal(ai.open, false)
  assert.equal(ai.workspaceExpanded, false)
  ai.toggleOpen(true)
  assert.equal(ai.usageNoticeOpen, true)
  expand(ai)
  assert.equal(ai.open, false)
  assert.equal(ai.workspaceExpanded, false)
})

test('expanding and restoring preserve side width, draft, attachment, conversation and pending queue identities', () => {
  const { ai } = stores()
  open(ai)
  ai.panelWidth = 447
  ai.inputText = '展开前的草稿'
  ai.attachedFiles = [{ name: 'context.txt', text: '已选择的附件' }]
  ai.messages = [{ id: 'keep-message', role: 'user', text: '保留这条会话', at: '2026-11-13T06:00:00Z' }]
  ai.queuedMessages = [{ queueId: 'keep-queue', userMsg: '下一条问题' }]
  const keep = { convId: ai.localConvId, messages: ai.messages, files: ai.attachedFiles, queue: ai.queuedMessages }
  expand(ai)
  assert.equal(ai.workspaceExpanded, true)
  ai.setWorkspaceExpanded(false)
  assert.equal(ai.workspaceExpanded, false)
  assert.equal(ai.open, true)
  assert.equal(ai.panelWidth, 447)
  assert.equal(ai.inputText, '展开前的草稿')
  assert.equal(ai.localConvId, keep.convId)
  assert.equal(ai.messages, keep.messages)
  assert.equal(ai.attachedFiles, keep.files)
  assert.equal(ai.queuedMessages, keep.queue)
})

test('closing resets presentation and reopening starts in the ordinary sidebar', () => {
  const { ai } = stores()
  open(ai); expand(ai)
  ai.toggleOpen(false)
  assert.equal(ai.workspaceExpanded, false)
  open(ai)
  assert.equal(ai.workspaceExpanded, false)
})

test('dragging cannot overwrite remembered side width while expanded', () => {
  const { ai, app } = stores()
  open(ai); ai.panelWidth = 447; expand(ai)
  ai.setPanelWidth(1500, app, 1600)
  assert.equal(ai.panelWidth, 447)
  ai.setWorkspaceExpanded(false)
  ai.setPanelWidth(420, app, 1600)
  assert.equal(ai.panelWidth, 420)
})

test('opening an owned report restores sidebar while preserving the same assistant conversation', () => {
  const { ai, app } = stores()
  open(ai); ai.seedDemoReportCards('portal.home'); expand(ai)
  const id = ai.messages.find(message => message.artifacts?.length).artifacts[0]
  const messages = ai.messages
  ai.openReportArtifact(id, app)
  assert.equal(app.activeTempTabId, id)
  assert.equal(ai.workspaceExpanded, false)
  assert.equal(ai.open, true)
  assert.equal(ai.messages, messages)
})

const renderer = createRenderer({
  createElement: tag => ({ tag, children: [] }), createText: text => ({ text }), createComment: text => ({ text }),
  insert: (child, parent) => parent.children.push(child), remove() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null, patchProp() {}
})

test('expanded layout releases the side squeeze and its width style, then restores them on return', async () => {
  const { ai, pinia } = stores()
  open(ai); ai.panelWidth = 492
  const panel = { style: style() }
  let layout
  const node = renderer.createApp({ setup() { layout = useAiPanelLayout(ref(panel)); return () => h('div') } })
  node.use(pinia).mount({ children: [] })
  try {
    assert.equal(layout.panelWidthStyle.value.width, '492px')
    assert.equal(document.body.classList.contains('ai-squeeze'), true)
    expand(ai); await nextTick()
    assert.deepEqual(layout.panelWidthStyle.value, {})
    assert.equal(document.body.classList.contains('ai-squeeze'), false)
    assert.equal(document.body.style.getPropertyValue('--active-ai-panel-width'), '')
    ai.setWorkspaceExpanded(false); await nextTick()
    assert.equal(layout.panelWidthStyle.value.width, '492px')
    assert.equal(document.body.classList.contains('ai-squeeze'), true)
  } finally { node.unmount() }
})

test('viewport clamps use remembered side width, ignoring transient expanded DOM width during restoration', async () => {
  const { ai, pinia } = stores()
  open(ai)
  window.innerWidth = 1600
  // The CSS width transition still reports the former workspace width.
  const panel = { offsetWidth: 1432, style: { ...style(), width: '380px' } }
  let layout
  const node = renderer.createApp({ setup() { layout = useAiPanelLayout(ref(panel)); return () => h('div') } })
  node.use(pinia).mount({ children: [] })
  try {
    assert.equal(typeof layout.clampPanelWidthToViewport, 'function', 'viewport clamps must not write animated DOM widths back into side preference')
    expand(ai); await nextTick()
    layout.clampPanelWidthToViewport()
    assert.equal(ai.panelWidth, 380)
    ai.setWorkspaceExpanded(false); await nextTick()
    layout.clampPanelWidthToViewport()
    assert.equal(ai.panelWidth, 380)
    ai.panelWidth = 447
    layout.clampPanelWidthToViewport()
    assert.equal(ai.panelWidth, 447)
    // A genuinely narrower viewport still clamps the remembered preference.
    window.innerWidth = 740
    layout.clampPanelWidthToViewport()
    assert.equal(ai.panelWidth, 420)
  } finally { node.unmount(); window.innerWidth = 1600 }
})

function mountWorkspace() {
  assert.equal(typeof useAiWorkspaceExpansion, 'function', 'workspace bounds and lifecycle must be implemented')
  const { ai, app, pinia } = stores()
  open(ai)
  mainLeft = 168; topbarBottom = 56; visibleDialogs = []
  window.innerWidth = 1600; window.innerHeight = 900
  const routePath = ref('/portal/home')
  const panel = { querySelector: () => ({ focus() {} }), contains: () => false }
  let workspace
  const node = renderer.createApp({ setup() { workspace = useAiWorkspaceExpansion(ref(panel), routePath); return () => h('div') } })
  node.use(pinia).mount({ children: [] })
  return { ai, app, node, workspace, routePath }
}
function keydown({ key = 'Escape', defaultPrevented = false } = {}) {
  const event = { key, defaultPrevented, preventDefault() { this.defaultPrevented = true } }
  for (const listener of listeners.get('keydown') || []) listener(event)
  return event
}
function commitAnimationFrame() {
  const callbacks = [...animationFrames.values()]
  animationFrames.clear()
  for (const callback of callbacks) callback(0)
}

test('restore suppresses only its own width transition synchronously until two committed frames', async () => {
  const { ai, node, workspace } = mountWorkspace()
  try {
    assert.equal(workspace.restoringSidebar?.value, false)
    expand(ai)
    assert.equal(workspace.restoringSidebar.value, false)
    ai.setWorkspaceExpanded(false)
    // The class must be set before Vue commits the sidebar geometry.
    assert.equal(workspace.restoringSidebar.value, true)
    assert.equal(animationFrames.size, 1)
    await nextTick()
    commitAnimationFrame()
    assert.equal(workspace.restoringSidebar.value, true)
    assert.equal(animationFrames.size, 1)
    commitAnimationFrame()
    assert.equal(workspace.restoringSidebar.value, false)
    assert.equal(animationFrames.size, 0)
    ai.toggleOpen(false)
    assert.equal(workspace.restoringSidebar.value, false)
    open(ai)
    assert.equal(workspace.restoringSidebar.value, false)
    assert.equal(animationFrames.size, 0)
  } finally { node.unmount() }
})

test('re-expansion, closing and unmount cancel restoration frames instead of leaking a later transition reset', () => {
  const { ai, node, workspace } = mountWorkspace()
  let unmounted = false
  try {
    expand(ai); ai.setWorkspaceExpanded(false)
    assert.equal(workspace.restoringSidebar?.value, true)
    expand(ai)
    assert.equal(workspace.restoringSidebar.value, false)
    assert.equal(animationFrames.size, 0)
    ai.setWorkspaceExpanded(false); commitAnimationFrame()
    ai.toggleOpen(false)
    assert.equal(workspace.restoringSidebar.value, false)
    assert.equal(animationFrames.size, 0)
    open(ai); expand(ai); ai.setWorkspaceExpanded(false)
    node.unmount()
    unmounted = true
    assert.equal(workspace.restoringSidebar.value, false)
    assert.equal(animationFrames.size, 0)
  } finally { if (!unmounted) node.unmount() }
})

test('workspace bounds follow the real main edge and topbar on resize, never remembered panel width', async () => {
  const { ai, node, workspace } = mountWorkspace()
  try {
    ai.panelWidth = 447; expand(ai); await nextTick()
    assert.deepEqual(workspace.workspaceBoundsStyle.value, { '--ai-workspace-left': '168px', '--ai-workspace-top': '56px', '--ai-workspace-width': '1432px', '--ai-workspace-height': '844px' })
    mainLeft = 58; topbarBottom = 64; window.innerWidth = 1095; window.innerHeight = 720
    observer.callback()
    assert.deepEqual(workspace.workspaceBoundsStyle.value, { '--ai-workspace-left': '58px', '--ai-workspace-top': '64px', '--ai-workspace-width': '1037px', '--ai-workspace-height': '656px' })
    assert.equal(ai.panelWidth, 447)
    ai.setWorkspaceExpanded(false); await nextTick()
    assert.deepEqual(workspace.workspaceBoundsStyle.value, {})
  } finally { node.unmount() }
})

test('Escape restores only the expanded workspace, after visible dialogs have priority', async () => {
  const { ai, node } = mountWorkspace()
  try {
    expand(ai); await nextTick()
    visibleDialogs = [{ getClientRects: () => [{ width: 300 }] }]
    assert.equal(keydown().defaultPrevented, false)
    assert.equal(ai.workspaceExpanded, true)
    visibleDialogs = []
    keydown({ defaultPrevented: true })
    assert.equal(ai.workspaceExpanded, true)
    keydown({ key: 'Enter' })
    assert.equal(ai.workspaceExpanded, true)
    assert.equal(keydown().defaultPrevented, true)
    assert.equal(ai.workspaceExpanded, false)
    assert.equal(ai.open, true)
  } finally { node.unmount() }
})

test('selecting the already active static page, a report or a new route restores the sidebar', async () => {
  const { ai, app, node, routePath } = mountWorkspace()
  try {
    expand(ai)
    app.setActiveStaticTab('portal.home')
    assert.equal(ai.workspaceExpanded, false)
    expand(ai)
    app.openTempTab({ id: 'report-from-menu', title: '报告', content: '报告正文' })
    assert.equal(ai.workspaceExpanded, false)
    expand(ai)
    routePath.value = '/agent/skills'; await nextTick()
    assert.equal(ai.workspaceExpanded, false)
    assert.equal(ai.open, true)
  } finally { node.unmount() }
})

test('unmount removes workspace observation, keyboard events and app-action subscriptions', async () => {
  const { ai, app, node } = mountWorkspace()
  assert.equal(observer.targets.size, 2)
  expand(ai)
  node.unmount()
  assert.equal(observer.targets.size, 0)
  assert.equal(listeners.get('keydown').size, 0)
  assert.equal(listeners.get('resize').size, 0)
  app.setActiveStaticTab('portal.home')
  assert.equal(ai.workspaceExpanded, true)
})

test('the header exposes expand between history and close, and an explicit restore action when expanded', async () => {
  const side = await renderToString(createSSRApp(AgentPanelHeader, { attentionLabel: 'Skill使用数据看板' }))
  assert.match(side, /aria-label="展开 AI 助手"/)
  assert.match(side, /aria-expanded="false"/)
  assert.ok(side.indexOf('ai-action-history') < side.indexOf('ai-action-expand'))
  assert.ok(side.indexOf('ai-action-expand') < side.indexOf('ai-action-collapse'))
  const expanded = await renderToString(createSSRApp(AgentPanelHeader, { attentionLabel: 'Skill使用数据看板', workspaceExpanded: true }))
  assert.match(expanded, /aria-label="还原侧栏"/)
  assert.match(expanded, /aria-expanded="true"/)
  assert.match(expanded, /<span[^>]*>还原侧栏<\/span>/)
  assert.match(expanded, /aria-label="收起 AI 助手"/)
})
