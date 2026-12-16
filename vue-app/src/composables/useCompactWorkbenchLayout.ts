import { onBeforeUnmount, onMounted } from 'vue'
import { useAppStore } from '@/stores/app'
import { useAIStore } from '@/stores/ai'

// Below the desktop baseline, keep the work area and panel controls on screen.
export function useCompactWorkbenchLayout() {
  const appStore = useAppStore()
  const aiStore = useAIStore()
  let previousWidth = window.innerWidth

  function collapsePanels() {
    appStore.setSidebarCollapsed(true, { persist: false })
    // An explicitly expanded assistant is already the compact workspace.
    if (!aiStore.workspaceExpanded) aiStore.toggleOpen(false)
  }

  function onViewportResize() {
    const width = window.innerWidth
    const narrowing = width < previousWidth
    previousWidth = width
    // Agent opening and chart relayout also dispatch same-width resize events.
    // Leave a manually reopened panel usable until the window really narrows.
    if (width < 1280 && narrowing) collapsePanels()
  }

  onMounted(() => {
    previousWidth = window.innerWidth
    if (previousWidth < 1280) collapsePanels()
    window.addEventListener('resize', onViewportResize)
  })

  onBeforeUnmount(() => window.removeEventListener('resize', onViewportResize))
}
