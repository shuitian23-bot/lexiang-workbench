import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { createRenderer, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'

const saved = Object.fromEntries(['window', 'document', 'localStorage'].map(key => [key, globalThis[key]]))
const entries = new Map()
const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)), removeItem: key => entries.delete(key) }
const listeners = new Map()
function classes() {
  const values = new Set()
  return {
    contains: value => values.has(value),
    add: (...items) => items.forEach(item => values.add(item)),
    remove: (...items) => items.forEach(item => values.delete(item)),
    toggle(value, force) { if (force) values.add(value); else values.delete(value) }
  }
}
function style() {
  const values = new Map()
  return {
    userSelect: '', cursor: '',
    setProperty: (key, value) => values.set(key, value),
    removeProperty: key => values.delete(key),
    getPropertyValue: key => values.get(key) || '',
    getPropertyPriority: () => ''
  }
}
globalThis.localStorage = storage
globalThis.window = {
  localStorage: storage, innerWidth: 1600, innerHeight: 900,
  location: { origin: 'http://panel-drag.test' },
  getSelection: () => ({ removeAllRanges() {} }),
  addEventListener(type, listener) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(listener) },
  removeEventListener(type, listener) { listeners.get(type)?.delete(listener) }
}
const main = { getBoundingClientRect: () => ({ left: 168, top: 0, right: window.innerWidth, bottom: 900, width: window.innerWidth - 168, height: 900 }) }
const topbar = { getBoundingClientRect: () => ({ left: 168, top: 0, right: window.innerWidth, bottom: 56, width: window.innerWidth - 168, height: 56 }) }
globalThis.document = {
  documentElement: { classList: classes(), style: style() },
  body: { classList: classes(), style: style() },
  getElementById: id => id === 'main-area' ? main : null,
  querySelector: selector => selector.includes('topbar') ? topbar : null,
  getSelection: () => ({ removeAllRanges() {} })
}

const host = createHttpServer()
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: { server: host } } })
const { useAIStore } = await server.ssrLoadModule('/src/stores/ai.ts')
const { useAppStore } = await server.ssrLoadModule('/src/stores/app.ts')
const { useAiPanelDrag, isAiPanelExpandReady, AI_PANEL_EXPAND_OVERSHOOT } = await server.ssrLoadModule('/src/composables/useAiPanelDrag.ts')
after(async () => {
  await server.close()
  host.close()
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

function mountDrag(width = 420) {
  entries.clear()
  window.innerWidth = 1600
  const pinia = createPinia()
  const app = useAppStore(pinia)
  const ai = useAIStore(pinia)
  app.user = 'drag-editor'
  ai.toggleOpen(true)
  if (ai.usageNoticeOpen) ai.acceptUsageNotice()
  ai.panelWidth = width
  const captures = new Set()
  const handle = {
    classList: classes(), focus() {},
    setPointerCapture: id => captures.add(id),
    hasPointerCapture: id => captures.has(id),
    releasePointerCapture: id => captures.delete(id)
  }
  const panel = {
    classList: classes(), style: style(),
    querySelector: () => ({ focus() {} }),
    get offsetWidth() { return ai.panelWidth },
    getBoundingClientRect: () => ({ left: window.innerWidth - ai.panelWidth, right: window.innerWidth, top: 0, bottom: 900, width: ai.panelWidth, height: 900 })
  }
  let drag
  const node = renderer.createApp({ setup() { drag = useAiPanelDrag(ref(panel), ref(handle)); return () => h('div') } })
  node.use(pinia).mount({ children: [] })
  return { ai, app, node, drag, handle, panel, captures, startX: window.innerWidth - width }
}

function pointer(fixture, overrides = {}) {
  return {
    clientX: fixture.startX, clientY: 200, pointerId: 7, pointerType: 'mouse', button: 0, isPrimary: true,
    currentTarget: fixture.handle, target: fixture.handle, defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true }, stopPropagation() {},
    ...overrides
  }
}
function dispatch(type, event = {}) {
  for (const listener of [...listeners.get(type) || []]) listener(event)
}
function moveToWidth(fixture, width) {
  fixture.lastPointerX = fixture.startX - (width - fixture.panelStartWidth)
  dispatch('pointermove', pointer(fixture, { clientX: fixture.lastPointerX }))
}
function start(fixture, overrides = {}) {
  fixture.panelStartWidth = fixture.ai.panelWidth
  fixture.drag.beginDrag(pointer(fixture, overrides))
}
function release(fixture, overrides = {}) {
  dispatch('pointerup', pointer(fixture, { clientX: fixture.lastPointerX ?? fixture.startX, ...overrides }))
}
function key(keyName) {
  return { key: keyName, defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, stopPropagation() {} }
}
function assertClean(fixture, mounted = true) {
  assert.equal(fixture.drag.dragActive.value, false)
  assert.equal(fixture.drag.expandReady.value, false)
  assert.equal(fixture.captures.size, 0)
  for (const type of ['pointermove', 'pointerup', 'pointercancel', 'blur', 'keydown']) {
    assert.equal(listeners.get(type)?.size || 0, 0, `${type} listeners must be released`)
  }
  assert.equal(listeners.get('resize')?.size || 0, mounted ? 1 : 0, 'viewport listener belongs to the mounted separator lifetime')
}

test('expand threshold is beyond ordinary side-panel resizing', () => {
  assert.equal(AI_PANEL_EXPAND_OVERSHOOT, 80)
  assert.equal(isAiPanelExpandReady(492, 492), false)
  assert.equal(isAiPanelExpandReady(571, 492), false)
  assert.equal(isAiPanelExpandReady(572, 492), true)
})

test('ordinary drag adjusts and remembers width without expanding', () => {
  const fixture = mountDrag()
  try {
    start(fixture)
    assert.equal(fixture.drag.dragActive.value, true)
    moveToWidth(fixture, 460)
    assert.equal(fixture.ai.panelWidth, 460)
    assert.equal(fixture.drag.expandReady.value, false)
    assert.equal(fixture.ai.workspaceExpanded, false)
    release(fixture)
    assert.equal(fixture.ai.panelWidth, 460)
    assertClean(fixture)
  } finally { fixture.node.unmount() }
})

test('crossing the threshold previews expansion and only release expands while preserving conversation and original width', () => {
  const fixture = mountDrag(447)
  const { ai, drag } = fixture
  ai.inputText = '继续分析这份报告'
  ai.messages = [{ id: 'kept-message', role: 'assistant', text: '已生成报告', at: '2026-11-26T04:00:00Z' }]
  ai.attachedFiles = [{ name: 'report.txt', text: '数据' }]
  ai.queuedMessages = [{ queueId: 'kept-queue', userMsg: '下一条问题' }]
  const kept = { messages: ai.messages, files: ai.attachedFiles, queue: ai.queuedMessages, conversation: ai.localConvId }
  try {
    start(fixture)
    moveToWidth(fixture, ai.maxPanelWidth() + 100)
    assert.equal(drag.expandReady.value, true)
    assert.equal(ai.workspaceExpanded, false, 'preview must not commit expansion')
    release(fixture)
    assert.equal(ai.workspaceExpanded, true)
    assert.equal(ai.panelWidth, 447, 'returning to the side must recover the pre-drag width')
    assert.equal(ai.inputText, '继续分析这份报告')
    assert.equal(ai.messages, kept.messages)
    assert.equal(ai.attachedFiles, kept.files)
    assert.equal(ai.queuedMessages, kept.queue)
    assert.equal(ai.localConvId, kept.conversation)
    assertClean(fixture)
  } finally { fixture.node.unmount() }
})

test('dragging back below the threshold cancels preview and commits only the ordinary width', () => {
  const fixture = mountDrag()
  try {
    start(fixture)
    moveToWidth(fixture, 620)
    assert.equal(fixture.drag.expandReady.value, true)
    moveToWidth(fixture, 450)
    assert.equal(fixture.drag.expandReady.value, false)
    release(fixture)
    assert.equal(fixture.ai.workspaceExpanded, false)
    assert.equal(fixture.ai.panelWidth, 450)
    assertClean(fixture)
  } finally { fixture.node.unmount() }
})

test('release uses its own pointer position even if the final move event was skipped', () => {
  const fixture = mountDrag(447)
  try {
    start(fixture)
    release(fixture, { clientX: fixture.startX - 200 })
    assert.equal(fixture.ai.workspaceExpanded, true)
    assert.equal(fixture.ai.panelWidth, 447)
    assertClean(fixture)
  } finally { fixture.node.unmount() }
})

test('viewport relayout during drag does not move the gesture threshold', () => {
  const fixture = mountDrag()
  try {
    start(fixture)
    window.innerWidth = 740
    dispatch('resize')
    moveToWidth(fixture, 510)
    assert.equal(fixture.drag.expandReady.value, false, 'newly clamped side width must not lower the captured threshold')
    moveToWidth(fixture, 600)
    assert.equal(fixture.drag.expandReady.value, true)
    fixture.drag.cancelDrag()
    assert.equal(fixture.ai.workspaceExpanded, false)
    assertClean(fixture)
  } finally { fixture.node.unmount(); window.innerWidth = 1600 }
})

test('separator ARIA maximum follows viewport changes outside a gesture and unmount removes its viewport listener', () => {
  const fixture = mountDrag()
  let unmounted = false
  try {
    assert.equal(fixture.drag.separatorMax.value, 492)
    assertClean(fixture)
    window.innerWidth = 740
    dispatch('resize')
    assert.equal(fixture.drag.separatorMax.value, 420)
    fixture.drag.onHandleKeydown(key('End'))
    assert.equal(fixture.ai.panelWidth, 420)
    assert.equal(fixture.drag.separatorValue.value, 420)
    assertClean(fixture)
    window.innerWidth = 1600
    dispatch('resize')
    assert.equal(fixture.drag.separatorMax.value, 492)
    fixture.node.unmount()
    unmounted = true
    assertClean(fixture, false)
  } finally { if (!unmounted) fixture.node.unmount(); window.innerWidth = 1600 }
})

for (const reason of ['Escape', 'pointercancel', 'blur', 'unmount']) {
  test(`${reason} cancels a pending expansion, restores width and removes capture/listeners`, () => {
    const fixture = mountDrag(447)
    let unmounted = false
    try {
      start(fixture)
      moveToWidth(fixture, 620)
      if (reason === 'Escape') dispatch('keydown', key('Escape'))
      else if (reason === 'unmount') { fixture.node.unmount(); unmounted = true }
      else dispatch(reason, pointer(fixture))
      assert.equal(fixture.ai.workspaceExpanded, false)
      assert.equal(fixture.ai.panelWidth, 447)
      assertClean(fixture, !unmounted)
    } finally { if (!unmounted) fixture.node.unmount() }
  })
}

test('secondary button and nonprimary pointer cannot start resizing', () => {
  const fixture = mountDrag()
  try {
    start(fixture, { button: 2 })
    assertClean(fixture)
    start(fixture, { isPrimary: false })
    assertClean(fixture)
    assert.equal(fixture.ai.panelWidth, 420)
  } finally { fixture.node.unmount() }
})

test('an unrelated pointer cannot change width or release the active drag', () => {
  const fixture = mountDrag()
  try {
    start(fixture)
    dispatch('pointermove', pointer(fixture, { pointerId: 8, clientX: 0 }))
    release(fixture, { pointerId: 8 })
    assert.equal(fixture.drag.dragActive.value, true)
    assert.equal(fixture.ai.panelWidth, 420)
    fixture.drag.cancelDrag()
    assertClean(fixture)
  } finally { fixture.node.unmount() }
})

test('closing the assistant during drag cancels preview without reopening or expanding it', async () => {
  const fixture = mountDrag(447)
  try {
    start(fixture)
    moveToWidth(fixture, 620)
    fixture.ai.toggleOpen(false)
    await nextTick()
    release(fixture)
    assert.equal(fixture.ai.open, false)
    assert.equal(fixture.ai.workspaceExpanded, false)
    assertClean(fixture)
  } finally { fixture.node.unmount() }
})

test('keyboard separator supports width limits and Enter expansion without discarding the draft', () => {
  const fixture = mountDrag(420)
  const { ai, drag } = fixture
  try {
    ai.inputText = '键盘编辑草稿'
    const left = key('ArrowLeft')
    drag.onHandleKeydown(left)
    assert.equal(left.defaultPrevented, true)
    assert.ok(ai.panelWidth > 420)
    const widened = ai.panelWidth
    drag.onHandleKeydown(key('ArrowRight'))
    assert.ok(ai.panelWidth < widened)
    drag.onHandleKeydown(key('Home'))
    assert.equal(ai.panelWidth, drag.separatorMin)
    drag.onHandleKeydown(key('End'))
    assert.equal(ai.panelWidth, drag.separatorMax.value)
    assert.equal(ai.workspaceExpanded, false, 'maximum ordinary width does not expand')
    drag.onHandleKeydown(key('Enter'))
    assert.equal(ai.workspaceExpanded, true)
    assert.equal(ai.inputText, '键盘编辑草稿')
    assertClean(fixture)
  } finally { fixture.node.unmount() }
})
