<script setup lang="ts">
// Adapted from the unified Skill's CS-C001 API; uses the project's tokens.
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'sm' | 'md' | 'lg'
    loading?: boolean
    disabled?: boolean
    ariaLabel?: string
  }>(),
  { variant: 'secondary', size: 'md', loading: false, disabled: false, ariaLabel: undefined }
)
</script>
<template>
  <button
    type="button"
    class="cs-action-button"
    :class="[`is-${variant}`, `size-${size}`]"
    :disabled="disabled || loading"
    :aria-label="ariaLabel"
    :aria-busy="loading || undefined"
  >
    <span v-if="loading" class="spinner" aria-hidden="true" /><slot name="leading" /><slot />
  </button>
</template>
<style scoped>
.cs-action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 0;
  height: 36px;
  padding: 0 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font: 500 13px/1 var(--font-body);
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 0.14s,
    border-color 0.14s;
}
.cs-action-button:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}
.cs-action-button:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}
.is-primary {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary);
}
.is-primary:hover {
  background: var(--color-primary-hover);
  color: var(--color-on-primary);
}
.is-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--color-primary);
}
.is-danger {
  color: var(--color-danger);
  border-color: var(--color-danger);
}
.is-danger:hover {
  color: var(--color-danger);
  background: var(--color-danger-subtle);
  border-color: var(--color-danger);
}
.size-sm {
  height: 28px;
  padding: 0 12px;
}
.size-lg {
  height: 44px;
}
.cs-action-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.spinner {
  width: 14px;
  height: 14px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
