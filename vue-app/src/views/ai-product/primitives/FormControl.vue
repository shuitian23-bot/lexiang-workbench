<script setup lang="ts">
import { useId } from 'vue'
defineOptions({ inheritAttrs: false })
withDefaults(
  defineProps<{
    modelValue?: string | number
    label: string
    kind?: 'text' | 'search' | 'number' | 'select' | 'date' | 'time' | 'datetime-local' | 'textarea'
    placeholder?: string
    helper?: string
    error?: string
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    requiredMark?: boolean
    options?: Array<{ label: string; value: string | number }>
  }>(),
  { kind: 'text', options: () => [], modelValue: '', placeholder: '', helper: '', error: '' }
)
const id = useId()
const emit = defineEmits<{ 'update:modelValue': [value: string]; blur: [] }>()
const update = (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value)
</script>
<template>
  <label class="cs-form-control" :class="{ 'is-invalid': error }">
    <span class="field-label"><span v-if="required && requiredMark" class="required-mark" aria-hidden="true">*</span>{{ label }}<span v-if="required" class="required">（必填）</span></span>
    <textarea
      v-if="kind === 'textarea'"
      v-bind="$attrs"
      class="field-input"
      :value="modelValue"
      :placeholder="placeholder"
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :aria-invalid="!!error"
      :aria-describedby="error || helper ? id : undefined"
      @input="update"
      @blur="emit('blur')"
    />
    <select
      v-else-if="kind === 'select'"
      v-bind="$attrs"
      class="field-input"
      :value="modelValue"
      :disabled="disabled"
      :required="required"
      :aria-invalid="!!error"
      :aria-describedby="error || helper ? id : undefined"
      @change="update"
      @blur="emit('blur')"
    >
      <option v-for="option in options" :key="String(option.value)" :value="option.value">
        {{ option.label }}
      </option>
    </select>
    <input
      v-else
      v-bind="$attrs"
      class="field-input"
      :type="kind"
      :value="modelValue"
      :placeholder="placeholder"
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :aria-invalid="!!error"
      :aria-describedby="error || helper ? id : undefined"
      @input="update"
      @blur="emit('blur')"
    />
    <span v-if="error || helper" :id="id" class="field-help" :class="{ error }">{{
      error || helper
    }}</span>
  </label>
</template>
<style scoped>
.cs-form-control {
  display: grid;
  align-content: start;
  gap: 8px;
  min-width: 0;
  font-size: 13px;
  color: var(--color-text);
}
.field-label {
  line-height: 1.5;
  font-weight: 500;
}
.required {
  color: var(--color-text-tertiary);
  font-size: 12px;
  font-weight: 400;
}
.required-mark {
  margin-inline-end: 4px;
  color: var(--color-danger);
}
.field-input {
  width: 100%;
  min-width: 0;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font: 400 13px/1.5 var(--font-body);
}
textarea.field-input {
  height: 128px;
  padding: 12px;
  resize: vertical;
}
.field-input:hover {
  border-color: var(--color-border-strong);
}
.field-input:focus {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}
.field-input:disabled {
  cursor: not-allowed;
  background: var(--color-bg-subtle);
}
.field-help {
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-text-secondary);
}
.error {
  color: var(--color-danger);
}
.is-invalid .field-input {
  border-color: var(--color-danger);
}
</style>
