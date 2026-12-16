import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { AI_PANEL_DEFAULT_WIDTH, useAIStore } from '@/stores/ai'
import { useAppStore } from '@/stores/app'

// Continue past ordinary side-panel resizing before offering workspace mode.
export const AI_PANEL_EXPAND_OVERSHOOT = 80
export function isAiPanelExpandReady(rawWidth: number, maxSideWidth: number) {
  return rawWidth >= maxSideWidth + AI_PANEL_EXPAND_OVERSHOOT
}

export function useAiPanelDrag(
  panelEl: Ref<HTMLElement | null>,
  handleEl: Ref<HTMLElement | null>
) {
  const aiStore = useAIStore()
  const appStore = useAppStore()
  const dragActive = ref(false)
  const expandReady = ref(false)
  const dragPreviewStyle = ref<Record<string, string>>({})
  const viewportWidth = ref(window.innerWidth)
  const separatorMin = AI_PANEL_DEFAULT_WIDTH
  const separatorMax = computed(() => aiStore.maxPanelWidth(viewportWidth.value))
  const separatorValue = computed(() => Math.round(aiStore.panelWidth))
  let pointerId: number | null = null
  let startX = 0
  let startWidth = 0
  let maxSideWidth = 0
  let previousUserSelect = ''
  let previousUserSelectPriority = ''
  let previousCursor = ''
  let previousCursorPriority = ''

  function measurePreview() {
    const main = document.getElementById('main-area')
    const topbar = document.querySelector('#main-area .topbar')
    const left = Math.max(0, main?.getBoundingClientRect().left || 0)
    const top = Math.max(0, topbar?.getBoundingClientRect().bottom || 0)
    dragPreviewStyle.value = {
      '--ai-drag-left': `${left}px`,
      '--ai-drag-top': `${top}px`
    }
  }

  function cleanup() {
    dragActive.value = false
    expandReady.value = false
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('keydown', onEscape, true)
    if (pointerId !== null && handleEl.value?.hasPointerCapture?.(pointerId)) {
      handleEl.value.releasePointerCapture(pointerId)
    }
    pointerId = null
    document.body.style.setProperty('user-select', previousUserSelect, previousUserSelectPriority)
    document.body.style.setProperty('cursor', previousCursor, previousCursorPriority)
  }

  function cancelDrag() {
    if (!dragActive.value) return
    cleanup()
    aiStore.setPanelWidth(startWidth, appStore, window.innerWidth)
  }

  function updatePointer(clientX: number) {
    const rawWidth = startWidth + startX - clientX
    expandReady.value = isAiPanelExpandReady(rawWidth, maxSideWidth)
    // The overshoot is a gesture only; never persist it as a panel preference.
    aiStore.setPanelWidth(Math.min(rawWidth, maxSideWidth), appStore, window.innerWidth)
    measurePreview()
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragActive.value || event.pointerId !== pointerId) return
    event.preventDefault()
    updatePointer(event.clientX)
  }

  function onPointerUp(event: PointerEvent) {
    if (!dragActive.value || event.pointerId !== pointerId) return
    updatePointer(event.clientX)
    const shouldExpand = expandReady.value
    cleanup()
    if (shouldExpand) {
      aiStore.setPanelWidth(startWidth, appStore, window.innerWidth)
      aiStore.setWorkspaceExpanded(true)
      // The separator is hidden in workspace mode; keep focus on its return.
      panelEl.value?.querySelector<HTMLButtonElement>('.ai-action-expand')?.focus()
    }
  }

  function onPointerCancel(event: PointerEvent) {
    if (event.pointerId === pointerId) cancelDrag()
  }

  function onBlur() { cancelDrag() }

  function onViewportResize() {
    // Internal relayout dispatches a resize event at the same viewport width.
    // Actual bounds changes still leave the gesture threshold stable.
    viewportWidth.value = window.innerWidth
    if (dragActive.value) measurePreview()
  }

  function onEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !dragActive.value) return
    event.preventDefault()
    event.stopPropagation()
    cancelDrag()
    handleEl.value?.focus()
  }

  function beginDrag(event: PointerEvent) {
    if (event.button !== 0 || event.isPrimary === false || !aiStore.open || aiStore.workspaceExpanded) return
    cancelDrag()
    event.preventDefault()
    pointerId = event.pointerId
    startX = event.clientX
    startWidth = aiStore.panelWidth
    maxSideWidth = aiStore.maxPanelWidth(window.innerWidth)
    previousUserSelect = document.body.style.getPropertyValue('user-select')
    previousUserSelectPriority = document.body.style.getPropertyPriority('user-select')
    previousCursor = document.body.style.getPropertyValue('cursor')
    previousCursorPriority = document.body.style.getPropertyPriority('cursor')
    document.body.style.setProperty('user-select', 'none')
    document.body.style.setProperty('cursor', 'col-resize')
    dragActive.value = true
    expandReady.value = false
    measurePreview()
    handleEl.value?.focus({ preventScroll: true })
    handleEl.value?.setPointerCapture?.(event.pointerId)
    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('blur', onBlur)
    window.addEventListener('keydown', onEscape, true)
  }

  function onHandleKeydown(event: KeyboardEvent) {
    if (!aiStore.open || aiStore.workspaceExpanded || dragActive.value) return
    const step = event.shiftKey ? 40 : 20
    let width = aiStore.panelWidth
    switch (event.key) {
      case 'ArrowLeft': width += step; break
      case 'ArrowRight': width -= step; break
      case 'Home': width = separatorMin; break
      case 'End': width = separatorMax.value; break
      case 'Enter':
        event.preventDefault()
        aiStore.setWorkspaceExpanded(true)
        panelEl.value?.querySelector<HTMLButtonElement>('.ai-action-expand')?.focus()
        return
      default: return
    }
    event.preventDefault()
    aiStore.setPanelWidth(width, appStore, window.innerWidth)
  }

  const stopState = watch([() => aiStore.open, () => aiStore.workspaceExpanded], () => {
    if (!aiStore.open || aiStore.workspaceExpanded) cancelDrag()
  }, { flush: 'sync' })

  onMounted(() => window.addEventListener('resize', onViewportResize))

  onBeforeUnmount(() => {
    cancelDrag()
    window.removeEventListener('resize', onViewportResize)
    stopState()
  })

  return {
    dragActive, expandReady, dragPreviewStyle,
    separatorMin, separatorMax, separatorValue,
    beginDrag, onHandleKeydown, cancelDrag
  }
}
