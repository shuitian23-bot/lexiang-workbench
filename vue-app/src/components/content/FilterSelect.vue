<script setup lang="ts">
import { onMounted, onUpdated, ref } from 'vue'

defineOptions({ inheritAttrs: false })
defineProps<{ label: string; ariaLabel?: string }>()
const selected = defineModel<string>({ required: true })
const control = ref<HTMLSelectElement>()
const optionLabel = ref('')

function readSelectedLabel() {
  optionLabel.value = control.value?.selectedOptions[0]?.label.trim() ?? ''
}

onMounted(readSelectedLabel)
onUpdated(readSelectedLabel)
</script>

<template>
  <span class="filter-select-control">
    <select ref="control" v-model="selected" class="filter-select-native" v-bind="$attrs" :aria-label="ariaLabel ?? label" @change="readSelectedLabel">
      <slot />
    </select>
    <span v-if="optionLabel" class="filter-select-value" aria-hidden="true">{{ label }} · {{ optionLabel }}</span>
  </span>
</template>

<style scoped>
.filter-select-control {
  position: relative;
  display: block;
  min-width: 0;
}

.filter-select-control > select.filter-select-native {
  width: 100%;
  min-width: 0;
}

/* The native control keeps its own arrow and keyboard behavior in the workbench. */
.filter-select-control:has(.filter-select-value) > select.filter-select-native {
  color: transparent !important;
}

.filter-select-control option {
  color: var(--color-text);
}

.filter-select-value {
  position: absolute;
  inset-inline: var(--space-3, 12px) var(--space-8, 32px);
  top: 50%;
  overflow: hidden;
  color: var(--color-text);
  font-size: var(--text-sm, 13px);
  font-weight: 400;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
  transform: translateY(-50%);
  pointer-events: none;
}
@media (forced-colors: active) {
  .filter-select-control:has(.filter-select-value) > select.filter-select-native { color: FieldText !important; }
  .filter-select-value { display: none; }
}
</style>
