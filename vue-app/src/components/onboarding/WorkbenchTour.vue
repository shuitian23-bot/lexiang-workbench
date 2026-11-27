<template>
  <Teleport to="body">
    <div
      v-if="running && currentStep"
      ref="layer"
      class="workbench-tour"
      :class="{ 'is-locating': !layout }"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="`${dialogId}-title`"
      :aria-describedby="`${dialogId}-body`"
      :aria-busy="!layout || changing"
      tabindex="-1"
      @wheel="guardScroll"
      @touchmove="guardScroll"
    >
      <template v-if="layout">
        <div class="tour-spotlight" :style="rectStyle(layout.highlight)" aria-hidden="true" />
        <span class="tour-sequence" :style="pointStyle(layout.badge)" aria-hidden="true">{{ index + 1 }}</span>
      </template>
      <p v-else class="tour-wait" role="status">正在定位引导入口…</p>

      <section
        ref="panel"
        class="tour-panel"
        :style="panelStyle"
        :data-placement="layout?.placement"
        tabindex="-1"
      >
        <span v-if="layout?.arrowVisible && !panelPosition.adjusted" class="tour-arrow" :style="arrowStyle" aria-hidden="true" />
        <div class="tour-panel-content">
          <header class="tour-header">
            <span class="tour-progress" aria-live="polite">新手指引 · {{ index + 1 }} / {{ steps.length }}</span>
            <button type="button" class="tour-close" aria-label="关闭新手指引" title="关闭新手指引" @click="finish('close')">×</button>
          </header>
          <h2 :id="`${dialogId}-title`">{{ currentStep.title }}</h2>
          <div :id="`${dialogId}-body`" class="tour-copy">
            <p>{{ currentStep.body }}</p>
            <p v-if="currentStep.note" class="tour-note">{{ currentStep.note }}</p>
          </div>
          <button v-if="currentStep.actionLabel" type="button" class="tour-action" @click="emit('action', currentStep)">{{ currentStep.actionLabel }} <span aria-hidden="true">→</span></button>
          <footer class="tour-footer">
            <button type="button" class="tour-skip" @click="finish('skip')">跳过</button>
            <div class="tour-navigation">
              <button v-if="index > 0" type="button" class="tour-button" :disabled="changing" @click="goTo(index - 1)">上一步</button>
              <button ref="nextButton" type="button" class="tour-button tour-primary" :disabled="changing" :aria-busy="changing" @click="advance">{{ changing ? '正在打开…' : index === steps.length - 1 ? '完成指引' : '下一步' }}</button>
            </div>
          </footer>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, type CSSProperties } from 'vue'
import { calculateTourLayout, intersectRects } from './tourGeometry.js'

interface TourStep {
  id: string
  target: string
  title: string
  body: string
  note?: string
  placement?: 'top' | 'bottom' | 'left' | 'right'
  actionLabel?: string
}
interface Rect { left: number; top: number; width: number; height: number }
type FinishReason = 'complete' | 'skip' | 'close' | 'unavailable'

const props = withDefaults(defineProps<{
  steps: TourStep[]
  active?: boolean
  startAt?: number
  beforeChange?: (nextIndex: number, currentIndex: number) => boolean | Promise<boolean>
}>(), { active: true, startAt: 0, beforeChange: undefined })
const emit = defineEmits<{
  finish: [reason: FinishReason]
  action: [step: TourStep]
  change: [index: number]
}>()
const dialogId = `workbench-tour-${getCurrentInstance()?.uid}`
const layer = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const nextButton = ref<HTMLButtonElement | null>(null)
const running = ref(false)
const changing = ref(false)
const index = ref(0)
const currentStep = computed(() => props.steps[index.value])
const layout = shallowRef<ReturnType<typeof calculateTourLayout>>(null)
const bounds = shallowRef<Rect>({ left: 0, top: 0, width: 0, height: 0 })
const panelPosition = computed(() => {
  const viewport = bounds.value
  const width = Math.max(1, Math.min(360, viewport.width - 24))
  const maxHeight = Math.max(1, viewport.height - 24)
  const original = layout.value?.panel
  let left = original?.left ?? 0
  let top = original?.top ?? 0
  if (original) {
    const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))
    left = clamp(left, viewport.left + 12, viewport.left + viewport.width - width - 12)
    top = clamp(top, viewport.top + 12, viewport.top + viewport.height - Math.min(original.height, maxHeight) - 12)
  }
  return { left, top, width, maxHeight, adjusted: Boolean(original && (left !== original.left || top !== original.top)) }
})
const panelStyle = computed<CSSProperties>(() => ({
  '--tour-max-height': `${panelPosition.value.maxHeight}px`,
  left: `${panelPosition.value.left}px`,
  top: `${panelPosition.value.top}px`,
  width: `${panelPosition.value.width}px`,
  maxHeight: `${panelPosition.value.maxHeight}px`,
  visibility: layout.value ? 'visible' : 'hidden'
}))
const arrowStyle = computed<CSSProperties>(() => {
  if (!layout.value) return {}
  return ['top', 'bottom'].includes(layout.value.placement)
    ? { left: `${layout.value.arrowOffset}px` }
    : { top: `${layout.value.arrowOffset}px` }
})
const pointStyle = (point: { left: number; top: number }) => ({ left: `${point.left}px`, top: `${point.top}px` })
const rectStyle = (rect: Rect) => ({ ...pointStyle(rect), width: `${rect.width}px`, height: `${rect.height}px` })

let mounted = false
let generation = 0
let frame = 0
let missingTimer: ReturnType<typeof setTimeout> | undefined
let mutationObserver: MutationObserver | undefined
let resizeObserver: ResizeObserver | undefined
let trackedTarget: Element | null = null
let scrolledTarget: Element | null = null
let restoreTarget: HTMLElement | null = null
let needsFocus = true
const muted = new Map<HTMLElement, { inert: string | null; ariaHidden: string | null }>()

function viewportBounds(): Rect {
  const viewport = window.visualViewport
  return { left: viewport?.offsetLeft ?? 0, top: viewport?.offsetTop ?? 0, width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight }
}

function muteBackground() {
  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement) || child === layer.value || child.contains(layer.value) || ['SCRIPT', 'STYLE', 'LINK'].includes(child.tagName) || muted.has(child)) continue
    muted.set(child, { inert: child.getAttribute('inert'), ariaHidden: child.getAttribute('aria-hidden') })
    child.setAttribute('inert', '')
    child.setAttribute('aria-hidden', 'true')
  }
}

function isRendered(target: Element) {
  if (!target.isConnected || layer.value?.contains(target) || !target.getClientRects().length) return false
  const rect = target.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false
  for (let node: Element | null = target; node; node = node.parentElement) {
    const style = window.getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity) === 0) return false
  }
  return true
}

function visibleRect(target: Element, viewport: Rect): Rect | null {
  let rect: Rect | null = intersectRects(target.getBoundingClientRect(), viewport)
  for (let parent = target.parentElement; parent && rect; parent = parent.parentElement) {
    const style = window.getComputedStyle(parent)
    const clipX = /(auto|scroll|hidden|clip)/.test(style.overflowX)
    const clipY = /(auto|scroll|hidden|clip)/.test(style.overflowY)
    if (!clipX && !clipY) continue
    const box = parent.getBoundingClientRect()
    rect = intersectRects(rect, {
      left: clipX ? box.left + parent.clientLeft : viewport.left,
      top: clipY ? box.top + parent.clientTop : viewport.top,
      width: clipX ? parent.clientWidth : viewport.width,
      height: clipY ? parent.clientHeight : viewport.height
    })
  }
  return rect
}

function clearMissingTimer() {
  clearTimeout(missingTimer)
  missingTimer = undefined
}

function waitForTarget() {
  if (changing.value) return
  layout.value = null
  if (missingTimer) return
  missingTimer = setTimeout(() => finish('unavailable'), 2000)
}

function observeTarget(target: Element) {
  if (trackedTarget === target) return
  if (trackedTarget) resizeObserver?.unobserve(trackedTarget)
  trackedTarget = target
  resizeObserver?.observe(target)
}

async function measure() {
  if (!running.value || !currentStep.value) return
  const token = generation
  bounds.value = viewportBounds()
  await nextTick()
  if (!running.value || token !== generation) return
  let candidates: Element[] = []
  try { candidates = Array.from(document.querySelectorAll(currentStep.value.target)).filter(isRendered) } catch { /* Invalid or unavailable selectors fail closed. */ }
  const target = candidates.find(candidate => visibleRect(candidate, bounds.value)) ?? candidates[0]
  if (!target) { waitForTarget(); return }
  observeTarget(target)
  let rect = visibleRect(target, bounds.value)
  if (!rect && scrolledTarget !== target) {
    scrolledTarget = target
    target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    rect = visibleRect(target, bounds.value)
  }
  if (!rect || !panel.value) { waitForTarget(); return }
  const measured = panel.value.getBoundingClientRect()
  layout.value = calculateTourLayout(rect, bounds.value, measured, currentStep.value.placement)
  if (!layout.value) { waitForTarget(); return }
  clearMissingTimer()
  if (needsFocus) {
    needsFocus = false
    await nextTick()
    if (token === generation && running.value) nextButton.value?.focus({ preventScroll: true })
  }
}

function scheduleMeasure() {
  if (!running.value || frame) return
  frame = requestAnimationFrame(() => { frame = 0; void measure() })
}

function onResize() {
  scrolledTarget = null
  scheduleMeasure()
}

function guardScroll(event: Event) {
  if (!(event.target instanceof Node) || !panel.value?.contains(event.target)) event.preventDefault()
}

function onKeydown(event: KeyboardEvent) {
  if (!running.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopImmediatePropagation()
    finish('close')
    return
  }
  if (event.key !== 'Tab') return
  const buttons = layout.value ? Array.from(panel.value?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []) : []
  const first = buttons[0]
  const last = buttons[buttons.length - 1]
  if (!first) { event.preventDefault(); layer.value?.focus({ preventScroll: true }); return }
  if (!panel.value?.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus({ preventScroll: true })
  }
}

function onFocus(event: FocusEvent) {
  if (running.value && event.target instanceof Node && !layer.value?.contains(event.target)) {
    ;(layout.value && !changing.value ? nextButton.value : layer.value)?.focus({ preventScroll: true })
  }
}

function stop(restoreFocus = true) {
  generation += 1
  running.value = false
  changing.value = false
  layout.value = null
  clearMissingTimer()
  cancelAnimationFrame(frame)
  frame = 0
  mutationObserver?.disconnect()
  resizeObserver?.disconnect()
  mutationObserver = undefined
  resizeObserver = undefined
  trackedTarget = null
  scrolledTarget = null
  window.removeEventListener('resize', onResize)
  window.removeEventListener('scroll', scheduleMeasure, true)
  window.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('focusin', onFocus, true)
  window.visualViewport?.removeEventListener('resize', onResize)
  window.visualViewport?.removeEventListener('scroll', scheduleMeasure)
  muted.forEach((attributes, element) => {
    for (const [name, value] of [['inert', attributes.inert], ['aria-hidden', attributes.ariaHidden]] as const) {
      if (value === null) element.removeAttribute(name)
      else element.setAttribute(name, value)
    }
  })
  muted.clear()
  if (restoreFocus) {
    if (restoreTarget?.isConnected) restoreTarget.focus({ preventScroll: true })
    restoreTarget = null
  }
}

function finish(reason: FinishReason) {
  if (!running.value) return
  stop()
  emit('finish', reason)
}

async function goTo(nextIndex: number) {
  if (!running.value || changing.value || nextIndex < 0 || nextIndex >= props.steps.length) return
  const prepare = props.beforeChange
  const token = generation
  if (prepare) {
    changing.value = true
    clearMissingTimer()
    try {
      if (await prepare(nextIndex, index.value) !== true) return
    } catch {
      return
    } finally {
      if (running.value && token === generation) {
        changing.value = false
        scheduleMeasure()
      }
    }
    if (!running.value || token !== generation) return
  }
  generation += 1
  clearMissingTimer()
  index.value = nextIndex
  // Prepared steps keep the previous geometry until the next measurement.
  if (!prepare) layout.value = null
  scrolledTarget = null
  needsFocus = true
  layer.value?.focus({ preventScroll: true })
  emit('change', nextIndex)
  scheduleMeasure()
}

function advance() {
  if (!running.value || changing.value) return
  if (index.value === props.steps.length - 1) finish('complete')
  else goTo(index.value + 1)
}

async function reset() {
  if (!mounted) return
  stop(false)
  index.value = Math.max(0, Math.min(props.steps.length - 1, Math.trunc(props.startAt) || 0))
  if (!props.active || !props.steps.length) { stop(); return }
  if (!restoreTarget) restoreTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null
  bounds.value = viewportBounds()
  running.value = true
  needsFocus = true
  const token = generation
  await nextTick()
  if (token !== generation || !running.value) return
  layer.value?.focus({ preventScroll: true })
  muteBackground()
  mutationObserver = new MutationObserver(records => {
    if (records.every(record => layer.value?.contains(record.target))) return
    muteBackground()
    scheduleMeasure()
  })
  mutationObserver.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-expanded'] })
  resizeObserver = new ResizeObserver(scheduleMeasure)
  if (panel.value) resizeObserver.observe(panel.value)
  window.addEventListener('resize', onResize)
  window.addEventListener('scroll', scheduleMeasure, true)
  window.addEventListener('keydown', onKeydown, true)
  window.addEventListener('focusin', onFocus, true)
  window.visualViewport?.addEventListener('resize', onResize)
  window.visualViewport?.addEventListener('scroll', scheduleMeasure)
  emit('change', index.value)
  scheduleMeasure()
}

watch([() => props.active, () => props.steps, () => props.startAt], () => void reset(), { deep: true, flush: 'post' })
onMounted(() => { mounted = true; void reset() })
onBeforeUnmount(() => { mounted = false; stop() })
</script>

<style scoped>
.workbench-tour {
  --tour-surface: var(--bg-card, var(--card-bg, var(--color-surface)));
  --tour-dim: color-mix(in srgb, var(--text, var(--color-text)) 48%, transparent);
  position: fixed;
  inset: 0;
  z-index: calc(var(--z-modal, 1100) + 2000);
  color: var(--text, var(--color-text));
  font-family: var(--font-body);
  font-size: var(--font-size-base, var(--text-base, 14px));
  overscroll-behavior: contain;
  outline: none;
}
.workbench-tour.is-locating { background: var(--tour-dim); }
.tour-wait { position: absolute; inset: 45% var(--space-4, 16px) auto; margin: 0; color: var(--color-on-primary); text-align: center; }
.tour-spotlight { position: fixed; box-sizing: border-box; border: 2px solid var(--primary, var(--color-primary)); border-radius: var(--radius-md, 8px); box-shadow: 0 0 0 9999px var(--tour-dim); pointer-events: none; }
.tour-sequence { position: fixed; z-index: 1; display: grid; box-sizing: border-box; place-items: center; width: var(--space-6, 24px); height: var(--space-6, 24px); border: 2px solid var(--tour-surface); border-radius: var(--radius-full, 9999px); background: var(--primary, var(--color-primary)); color: var(--color-on-primary); font-size: var(--font-size-xs, var(--text-xs, 12px)); font-weight: 700; pointer-events: none; }
.tour-panel { position: fixed; z-index: 2; box-sizing: border-box; border: 1px solid var(--border, var(--color-border)); border-radius: var(--radius-lg, 12px); background: var(--tour-surface); box-shadow: var(--shadow-lg, var(--shadow-popover)); outline: none; }
.tour-panel-content { display: grid; box-sizing: border-box; gap: var(--space-3, 12px); max-height: calc(var(--tour-max-height) - 2px); overflow-y: auto; overscroll-behavior: contain; padding: var(--space-5, 20px); border-radius: inherit; }
.tour-header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2, 8px); }
.tour-progress { color: var(--primary, var(--color-primary)); font-size: var(--font-size-xs, var(--text-xs, 12px)); font-weight: 600; }
.tour-panel h2 { margin: 0; color: inherit; font-size: var(--font-size-md, var(--text-md, 16px)); line-height: var(--leading-tight, 1.3); font-weight: 600; overflow-wrap: anywhere; }
.tour-copy { display: grid; gap: var(--space-2, 8px); color: var(--text-2, var(--text-secondary, var(--color-text-secondary))); font-size: var(--font-size-sm, var(--text-sm, 13px)); line-height: var(--leading-relaxed, 1.7); overflow-wrap: anywhere; }
.tour-copy p { margin: 0; white-space: pre-line; }
.tour-copy .tour-note { padding: var(--space-2, 8px) var(--space-3, 12px); border-radius: var(--radius-md, 8px); background: var(--color-bg-subtle); }
.tour-close, .tour-action, .tour-skip, .tour-button { box-sizing: border-box; min-height: var(--control-height-sm, 28px); border: 1px solid transparent; border-radius: var(--radius-md, 8px); font: inherit; font-size: var(--font-size-sm, var(--text-sm, 13px)); cursor: pointer; }
.tour-close { flex: 0 0 auto; display: grid; place-items: center; width: var(--control-height-sm, 28px); padding: 0; background: transparent; color: var(--text-2, var(--text-secondary)); font-size: var(--font-size-xl, var(--text-xl, 20px)); line-height: 1; }
.tour-close:hover, .tour-skip:hover { background: var(--color-bg-subtle); }
.tour-action { justify-self: start; padding: var(--space-1, 4px) 0; background: transparent; color: var(--primary, var(--color-primary)); text-align: left; }
.tour-action:hover { text-decoration: underline; }
.tour-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-2, 8px); padding-top: var(--space-2, 8px); }
.tour-skip { padding: 0 var(--space-2, 8px); background: transparent; color: var(--text-2, var(--text-secondary)); }
.tour-navigation { display: flex; flex-wrap: wrap; gap: var(--space-2, 8px); margin-left: auto; }
.tour-button { min-height: var(--control-height-md, 36px); padding: 0 var(--space-3, 12px); border-color: var(--border, var(--color-border)); background: var(--tour-surface); color: var(--text, var(--color-text)); }
.tour-button:hover { border-color: var(--primary, var(--color-primary)); color: var(--primary, var(--color-primary)); }
.tour-primary { border-color: var(--primary, var(--color-primary)); background: var(--primary, var(--color-primary)); color: var(--color-on-primary); }
.tour-primary:hover { border-color: var(--primary-hover, var(--color-primary-hover)); background: var(--primary-hover, var(--color-primary-hover)); color: var(--color-on-primary); }
.tour-panel button:focus-visible { outline: 2px solid var(--primary, var(--color-primary)); outline-offset: 2px; box-shadow: var(--focus-ring); }
.tour-arrow { position: absolute; width: var(--space-3, 12px); height: var(--space-3, 12px); border: 1px solid var(--border, var(--color-border)); background: var(--tour-surface); pointer-events: none; }
.tour-panel[data-placement="bottom"] .tour-arrow { top: -7px; transform: translateX(-50%) rotate(45deg); border-right: 0; border-bottom: 0; }
.tour-panel[data-placement="top"] .tour-arrow { bottom: -7px; transform: translateX(-50%) rotate(45deg); border-left: 0; border-top: 0; }
.tour-panel[data-placement="right"] .tour-arrow { left: -7px; transform: translateY(-50%) rotate(45deg); border-right: 0; border-top: 0; }
.tour-panel[data-placement="left"] .tour-arrow { right: -7px; transform: translateY(-50%) rotate(45deg); border-left: 0; border-bottom: 0; }
@media (prefers-reduced-motion: reduce) { .workbench-tour, .workbench-tour * { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
</style>
