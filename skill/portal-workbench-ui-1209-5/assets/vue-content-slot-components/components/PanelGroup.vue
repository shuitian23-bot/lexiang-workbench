<script setup lang="ts">
import { getCurrentInstance } from 'vue'

const props = defineProps<{ title: string; bodyId?: string }>()
const expanded = defineModel<boolean | undefined>('expanded', { default: undefined })
const generatedId = `panel-group-${getCurrentInstance()!.uid}`
</script>

<template>
  <section class="panel-group">
    <h3 class="panel-group__heading">
      <button
        v-if="expanded !== undefined"
        class="panel-group__title panel-group__toggle"
        type="button"
        :aria-expanded="expanded"
        :aria-controls="props.bodyId || generatedId"
        @click="expanded = !expanded"
      >
        <span>{{ title }}</span>
        <slot name="meta" />
        <span class="panel-group__chevron" aria-hidden="true"></span>
      </button>
      <span v-else class="panel-group__title">{{ title }}<slot name="meta" /></span>
    </h3>
    <div v-show="expanded !== false" :id="props.bodyId || generatedId" class="panel-group__body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.panel-group {
  min-width: 0;
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md, 8px);
  background: var(--color-surface-subtle);
}
.panel-group__heading { margin: 0; border-radius: inherit; font: inherit; }
.panel-group__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
  min-height: var(--control-height-md, 36px);
  padding: var(--space-2, 8px) var(--space-3, 12px);
  color: var(--color-text);
  font-size: var(--text-sm, 13px);
  font-weight: 650;
  text-align: start;
}
.panel-group__toggle {
  width: 100%;
  border: 0;
  border-radius: inherit;
  background: transparent;
  font-family: inherit;
  cursor: pointer;
}
.panel-group__toggle:hover { background: var(--color-primary-subtle); }
.panel-group__toggle:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}
.panel-group__chevron {
  flex: none;
  width: 8px;
  height: 8px;
  margin-inline-start: auto;
  border-inline-end: 1.5px solid currentColor;
  border-block-end: 1.5px solid currentColor;
  color: var(--color-text-secondary);
  transform: translateY(-2px) rotate(45deg);
}
.panel-group__toggle[aria-expanded='true'] .panel-group__chevron {
  transform: translateY(2px) rotate(225deg);
}
.panel-group__body {
  min-width: 0;
  padding: var(--space-3, 12px);
  border-top: 1px solid var(--color-border-subtle);
  border-radius: 0 0 var(--radius-md, 8px) var(--radius-md, 8px);
  background: var(--color-surface);
}
</style>
