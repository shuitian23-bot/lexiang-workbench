import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { useAIStore } from '@/stores/ai'
import { useAppStore } from '@/stores/app'

// The same mounted assistant covers only the work area. Sidebar width remains
// independent, and the real shell edges are measured rather than duplicated.
export function useAiWorkspaceExpansion(
  panelEl: Ref<HTMLElement | null>,
  routePath: Readonly<Ref<string>>
) {
  const aiStore = useAIStore()
  const appStore = useAppStore()
  const bounds = ref<Record<string, string>>({})
  const restoringSidebar = ref(false)
  let observer: ResizeObserver | null = null
  let restoreFrame = 0

  const workspaceBoundsStyle = computed(() => aiStore.workspaceExpanded ? bounds.value : {})

  function measureWorkspace() {
    if (!aiStore.workspaceExpanded) return
    const main = document.getElementById('main-area')
    const topbar = document.querySelector('#main-area .topbar')
    if (!main || !topbar) return
    const left = Math.max(0, Math.min(window.innerWidth, main.getBoundingClientRect().left))
    const top = Math.max(0, Math.min(window.innerHeight, topbar.getBoundingClientRect().bottom))
    bounds.value = {
      '--ai-workspace-left': `${left}px`,
      '--ai-workspace-top': `${top}px`,
      '--ai-workspace-width': `${window.innerWidth - left}px`,
      '--ai-workspace-height': `${window.innerHeight - top}px`
    }
  }

  function cancelRestoreTransition() {
    if (restoreFrame) window.cancelAnimationFrame(restoreFrame)
    restoreFrame = 0
    restoringSidebar.value = false
  }

  const stopMode = watch(() => aiStore.workspaceExpanded, (expanded, wasExpanded) => {
    cancelRestoreTransition()
    if (expanded) {
      measureWorkspace()
    } else if (wasExpanded && aiStore.open) {
      // Commit the side geometry without interpolating from workspace width.
      // Release after it has painted; ordinary side open/close keeps its effect.
      restoringSidebar.value = true
      restoreFrame = window.requestAnimationFrame(() => {
        restoreFrame = window.requestAnimationFrame(() => {
          restoreFrame = 0
          restoringSidebar.value = false
        })
      })
    }
  }, { flush: 'sync' })
  const stopOpen = watch(() => aiStore.open, (isOpen) => {
    if (!isOpen) cancelRestoreTransition()
  }, { flush: 'sync' })
  const stopRoute = watch(routePath, () => aiStore.setWorkspaceExpanded(false))
  // Actions are observed rather than only their resulting IDs: clicking the
  // already selected business tab must also reveal it beneath the assistant.
  const stopActions = appStore.$onAction(({ name }) => {
    if (['setActiveStaticTab', 'openTempTab', 'setActiveTempTab'].includes(name)) {
      aiStore.setWorkspaceExpanded(false)
    }
  })

  function onEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !aiStore.workspaceExpanded) return
    const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"], dialog[open], .modal-mask.open, .agent-skill-modal.open')
    if ([...dialogs].some(dialog => dialog.getClientRects().length > 0)) return
    aiStore.setWorkspaceExpanded(false)
    event.preventDefault()
    panelEl.value?.querySelector<HTMLButtonElement>('.ai-action-expand')?.focus()
  }

  onMounted(() => {
    const main = document.getElementById('main-area')
    const topbar = document.querySelector('#main-area .topbar')
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measureWorkspace)
      if (main) observer.observe(main)
      if (topbar) observer.observe(topbar)
    }
    measureWorkspace()
    window.addEventListener('resize', measureWorkspace)
    // Run after document-level modal handlers; handled Escape events win.
    window.addEventListener('keydown', onEscape)
  })

  onBeforeUnmount(() => {
    cancelRestoreTransition()
    observer?.disconnect()
    window.removeEventListener('resize', measureWorkspace)
    window.removeEventListener('keydown', onEscape)
    stopMode()
    stopOpen()
    stopRoute()
    stopActions()
  })

  return { workspaceBoundsStyle, restoringSidebar }
}
