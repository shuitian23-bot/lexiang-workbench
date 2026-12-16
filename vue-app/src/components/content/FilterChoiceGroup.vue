<script setup lang="ts">
import { useId } from 'vue'

defineProps<{
  label: string
  single?: boolean
}>()

const labelId = useId()
</script>

<template>
  <div class="cs-filter-choice-group" :role="single ? 'radiogroup' : 'group'" :aria-labelledby="labelId">
    <span :id="labelId" class="cs-filter-choice-group__label">{{ label }}</span>
    <div class="cs-filter-choice-group__options"><slot /></div>
  </div>
</template>

<style scoped>
.cs-filter-choice-group {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  gap: var(--space-1, 4px) var(--space-4, 16px);
  min-inline-size: 0;
  padding: var(--space-2, 8px) var(--space-3, 12px);
  border-radius: var(--radius-filter-control, 8px);
  background: var(--color-bg-subtle);
  color: var(--color-text);
  font-size: var(--text-sm, 13px);
}

.cs-filter-choice-group__label {
  display: flex;
  align-items: center;
  min-block-size: var(--control-height-md, 36px);
  color: var(--color-text-secondary);
  font-weight: 600;
}

.cs-filter-choice-group__options {
  display: flex;
  flex: 1 1 220px;
  flex-wrap: wrap;
  align-items: start;
  gap: var(--space-2, 8px);
  min-inline-size: 0;
}

.cs-filter-choice-group__options > :deep(label) {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2, 8px);
  min-block-size: var(--control-height-md, 36px);
  max-inline-size: 100%;
  padding: var(--space-1, 4px) var(--space-3, 12px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-filter-control, 8px);
  background: var(--color-surface);
  overflow-wrap: anywhere;
  cursor: pointer;
}

.cs-filter-choice-group__options :deep(label > input) {
  flex: none;
  appearance: auto;
  inline-size: 16px;
  block-size: 16px;
  min-block-size: 0;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  box-shadow: none;
  accent-color: var(--color-primary);
  cursor: inherit;
}

.cs-filter-choice-group__options > :deep(label:hover:not(:has(input:disabled))) {
  border-color: var(--color-primary);
}

.cs-filter-choice-group__options > :deep(label:has(input:checked)) {
  border-color: var(--color-primary);
  background: var(--color-primary-subtle);
}

.cs-filter-choice-group__options > :deep(label:has(input:focus-visible)) {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.cs-filter-choice-group__options :deep(label > input:focus-visible) {
  outline: none;
}

.cs-filter-choice-group__options > :deep(label:has(input:disabled)) {
  border-color: var(--color-border-subtle);
  background: var(--color-bg-muted);
  color: var(--color-text-tertiary);
  cursor: not-allowed;
}
</style>
