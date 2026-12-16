<script setup lang="ts">
import type { RuleConnector } from '@/services/userProfileAttributeRules'

withDefaults(defineProps<{
  modelValue: RuleConnector | null
  ariaLabel?: string
  label?: string
  disabled?: boolean
}>(), {
  ariaLabel: '规则组关系',
  label: undefined
})

const emit = defineEmits<{ 'update:modelValue': [value: RuleConnector] }>()
</script>

<template>
  <div class="rule-logic-toggle" role="group" :aria-label="ariaLabel">
    <span v-if="label" class="rule-logic-label" aria-hidden="true">{{ label }}</span>
    <div class="rule-logic-options">
      <button type="button" :class="{ active: modelValue === 'and' }" :aria-pressed="modelValue === 'and'" :disabled="disabled" @click="emit('update:modelValue', 'and')">且</button>
      <button type="button" :class="{ active: modelValue === 'or' }" :aria-pressed="modelValue === 'or'" :disabled="disabled" @click="emit('update:modelValue', 'or')">或</button>
    </div>
  </div>
</template>

<style scoped>
.rule-logic-toggle { display: inline-flex; flex: 0 0 auto; flex-wrap: wrap; align-items: center; gap: var(--space-2, 8px); min-width: 0; }
.rule-logic-label { color: var(--color-text-secondary); white-space: nowrap; }
.rule-logic-options { display: inline-flex; overflow: hidden; border: 1px solid var(--color-primary); border-radius: var(--radius-md); background: var(--color-surface); }
.rule-logic-toggle button { width: 42px; height: calc(var(--control-height-md, 36px) - 2px); padding: 0; border: 0; background: transparent; color: var(--color-primary); font: inherit; font-weight: 500; cursor: pointer; }
.rule-logic-toggle button + button { border-left: 1px solid var(--color-primary); }
.rule-logic-toggle button:not(:disabled):not(.active):hover { background: var(--color-primary-subtle); }
.rule-logic-toggle button.active { background: var(--color-primary); color: var(--color-on-primary); }
.rule-logic-options:has(button:disabled) { border-color: var(--color-border); }
.rule-logic-toggle button:disabled { border-color: var(--color-border); background: var(--color-bg-muted); color: var(--color-text-disabled); cursor: not-allowed; }
.rule-logic-toggle button:focus-visible { position: relative; z-index: 1; outline: 2px solid currentColor; outline-offset: -4px; }
</style>
