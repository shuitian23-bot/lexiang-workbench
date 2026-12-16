<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import { normalizeTaskDialogTitle } from '../dialogTitle'
const props = withDefaults(defineProps<{ open: boolean; title: string; wide?: boolean }>(), {
  wide: false
})
const emit = defineEmits<{ close: [] }>(),
  dialog = ref<HTMLDialogElement | null>(null),
  expanded = ref(false)
const titleId = useId()
const displayTitle = computed(() => normalizeTaskDialogTitle(props.title))
function closeDialog() {
  if (dialog.value?.open) dialog.value.close()
}

async function sync() {
  await nextTick()
  if (props.open && !dialog.value?.open) dialog.value?.showModal()
  if (!props.open) {
    closeDialog()
    expanded.value = false
  }
}
watch(() => props.open, sync)
onMounted(sync)
onBeforeUnmount(closeDialog)
const content = ref<HTMLElement | null>(null)
defineExpose({
  getScrollTop: () => content.value?.scrollTop || 0,
  setScrollTop: (top: number) => { if (content.value) content.value.scrollTop = top },
  focusHeading: () => dialog.value?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
})
</script>
<template>
  <dialog
    ref="dialog"
    class="task-dialog"
    :class="{ wide, expanded }"
    :aria-labelledby="titleId"
    @cancel.prevent="emit('close')"
  >
    <header>
      <div class="dialog-heading"><slot name="header-leading" /><h2 :id="titleId" tabindex="-1">{{ displayTitle }}</h2></div>
      <div>
        <ActionButton v-if="wide" size="sm" :aria-pressed="expanded" @click="expanded = !expanded">{{
          expanded ? '退出全屏' : '全屏预览'
        }}</ActionButton><ActionButton size="sm" variant="ghost" class="dialog-close" aria-label="关闭弹窗" title="关闭" @click="emit('close')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></ActionButton>
      </div>
    </header>
    <div ref="content" class="dialog-content"><slot /></div>
    <footer v-if="$slots.footer"><slot name="footer" /></footer>
  </dialog>
</template>
<style scoped>
.cs-action-button.dialog-close { width: 28px; padding: 0; flex-shrink: 0; color: var(--color-text-secondary); }
.cs-action-button.dialog-close:hover { color: var(--color-primary); }
.task-dialog {
  --task-dialog-gutter: var(--space-6, 24px);
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  width: min(560px, calc(100% - 32px));
  max-width: none;
  max-height: calc(100dvh - 32px);
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-lg, 12px);
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: var(--shadow-lg, var(--shadow-popover));
}
.task-dialog[open] { display: flex; flex-direction: column; }
.wide { width: min(1100px, calc(100% - 32px)); }
.expanded { width: calc(100% - 32px); height: calc(100dvh - 32px); }
.task-dialog::backdrop { background: color-mix(in srgb, var(--color-text) 45%, transparent); }
header, footer {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
  padding: var(--space-3, 12px) var(--task-dialog-gutter);
}
header { justify-content: space-between; border-bottom: 1px solid var(--color-border-subtle); }
header h2 { margin: 0; font-size: var(--text-lg, 18px); line-height: 1.4; overflow-wrap: anywhere; }
header .dialog-heading { justify-content: flex-start; align-items: center; min-width: 0; }
header h2:focus { outline: none; }
header > div { display: flex; align-items: center; gap: var(--space-2, 8px); }
header > div:last-child { margin-inline-start: auto; }
.dialog-content {
  flex: 1 1 auto;
  min-height: 0;
  padding: var(--space-5, 20px) var(--task-dialog-gutter);
  overflow: auto;
  overscroll-behavior: contain;
}
footer { justify-content: flex-end; border-top: 1px solid var(--color-border-subtle); }
@media (max-width: 479px) {
  .task-dialog { --task-dialog-gutter: var(--space-4, 16px); }
}
</style>
