<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

const props = defineProps<{ label: string; options: string[] }>()
const value = defineModel<string>({ required: true })
const disclosure = ref<HTMLDetailsElement | null>(null)
const search = ref<HTMLInputElement | null>(null)
const trigger = ref<HTMLElement | null>(null)
const keyword = ref('')
const matches = computed(() => props.options.filter(option => option.toLowerCase().includes(keyword.value.trim().toLowerCase())))

async function toggle() {
  if (!disclosure.value?.open) return
  keyword.value = ''
  await nextTick()
  search.value?.focus()
}

function close(restoreFocus: boolean) {
  if (!disclosure.value?.open) return
  disclosure.value.open = false
  if (restoreFocus) trigger.value?.focus()
}

function choose(option: string) {
  value.value = option
  close(true)
}

function leave(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !disclosure.value?.contains(event.relatedTarget)) close(false)
}
</script>

<template>
  <details ref="disclosure" class="order-lookup" @toggle="toggle" @focusout="leave" @keydown.esc.stop.prevent="close(true)">
    <summary ref="trigger"><span>{{ label }} · {{ value || '全部' }}</span></summary>
    <div class="lookup-panel">
      <input ref="search" v-model="keyword" :aria-label="`搜索${label}`" :placeholder="`搜索${label}`" @keydown.enter.prevent />
      <button type="button" @click="choose('')">全部</button>
      <button v-for="option in matches" :key="option" type="button" :class="{ current: option === value }" @click="choose(option)">{{ option }}</button>
      <p v-if="!matches.length" role="status">暂无匹配选项。</p>
    </div>
  </details>
</template>

<style scoped>
.order-lookup { position: relative; min-width: 0; }
.order-lookup summary { position: relative; display: flex; align-items: center; box-sizing: border-box; height: var(--control-height-md, 36px); padding: 0 var(--space-8, 32px) 0 var(--space-3, 12px); border: 1px solid var(--color-border); border-radius: var(--radius-md, 8px); background: var(--color-surface); color: var(--color-text); font-size: var(--text-sm, 13px); cursor: pointer; }
.order-lookup summary span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.order-lookup summary::-webkit-details-marker { display: none; }
.order-lookup summary::after { position: absolute; right: 12px; width: 6px; height: 6px; border-bottom: 1px solid var(--color-text-secondary); border-right: 1px solid var(--color-text-secondary); content: ''; transform: translateY(-1px) rotate(45deg); }
.order-lookup summary:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 1px; }
.lookup-panel { position: absolute; z-index: 2; inset-inline: 0; top: calc(100% + 4px); display: grid; gap: 4px; padding: 8px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); box-shadow: var(--shadow-popover); }
.lookup-panel input, .lookup-panel button { min-width: 0; padding: 8px 8px; border-radius: var(--radius-md); font: inherit; }
.lookup-panel button { border: 0; background: var(--color-surface); text-align: start; cursor: pointer; }
.lookup-panel button:hover, .lookup-panel button.current { color: var(--color-primary); background: var(--color-primary-subtle); }
.lookup-panel p { margin: 0; padding: 8px 8px; color: var(--color-text-secondary); font-size: 12px; }
</style>
