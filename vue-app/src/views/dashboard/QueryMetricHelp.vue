<template>
  <button
    type="button"
    class="query-metric-help"
    :aria-label="`${label}统计口径`"
    :data-tooltip="definition"
    data-tooltip-placement="bottom"
  >?</button>
</template>

<script setup>
import { computed } from 'vue'
import { QUERY_METRIC_DEFINITIONS } from './queryMetricDefinitions.js'

const props = defineProps({
  metric: { type: String, required: true },
  label: { type: String, required: true }
})
const definition = computed(() => QUERY_METRIC_DEFINITIONS[props.metric] || '')
</script>

<style scoped>
.query-metric-help {
  display: inline-flex;
  width: 17px;
  height: 17px;
  align-items: center;
  justify-content: center;
  flex: none;
  margin-left: 4px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 50%;
  background: var(--color-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1;
  cursor: help;
  vertical-align: middle;
}
.query-metric-help:hover,
.query-metric-help:focus-visible {
  border-color: var(--color-primary);
  color: var(--color-primary);
  outline: none;
}
</style>
