<script setup lang="ts">
import MetricCard from '@/components/content/MetricCard.vue'
import UsageMiniTrend from './UsageMiniTrend.vue'

type Tone = 'blue' | 'purple' | 'green' | 'slate'
withDefaults(defineProps<{
  label: string; meta: string; sourceLabel: string
  rows: { date: string; [key: string]: string | number | null | undefined }[]
  series: { key: string; label: string }[]
  format?: 'number' | 'decimal' | 'percent'; tone?: Tone; featured?: boolean
}>(), { format: 'number', tone: 'blue' })
</script>

<template>
  <MetricCard :label="label" :meta="meta" class="usage-trend-metric-card" :class="{ 'is-featured': featured }">
    <template #header>
      <span class="usage-trend-metric-label">{{ label }}</span>
    </template>
    <template #value>
      <div class="usage-trend-metric-readout">
        <div class="usage-trend-metric-value"><slot name="value" /></div>
        <div class="usage-trend-metric-comparisons"><slot name="comparison" /></div>
      </div>
      <UsageMiniTrend :rows="rows" :series="series" :label="label" :source-label="sourceLabel" :format="format" :tone="tone" />
    </template>
  </MetricCard>
</template>

<style scoped>
.usage-trend-metric-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-radius: 12px;
  background: var(--color-surface);
}
.usage-trend-metric-card.is-featured {
  border-color: var(--color-primary-border);
  background: var(--info-grad-blue, var(--color-surface));
}
.usage-trend-metric-label { color: var(--color-text); font-size: var(--text-sm, 13px); font-weight: 600; }
.usage-trend-metric-readout { display: grid; align-content: start; gap: var(--space-2, 8px); flex: 1; min-width: 0; }
.usage-trend-metric-value { min-width: 0; font-variant-numeric: tabular-nums; }
.is-featured .usage-trend-metric-value :deep(strong) { color: var(--color-primary-active); }
.usage-trend-metric-comparisons { display: flex; flex-wrap: wrap; gap: var(--space-1, 4px); min-width: 0; }
.usage-trend-metric-comparisons :deep(span) {
  padding: 0 var(--space-2, 8px);
  border-radius: var(--radius-sm, 4px);
  background: var(--color-bg-subtle);
  color: var(--color-text-secondary);
  font-size: var(--text-xs, 12px);
  font-weight: 500;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.usage-trend-metric-comparisons :deep(.is-increase) { background: var(--color-success-subtle); color: var(--color-success); }
.usage-trend-metric-comparisons :deep(.is-decrease) { background: var(--color-danger-subtle); color: var(--chart-danger); }
.usage-trend-metric-card :deep(.cs-metric-card__value) { display: flex; flex: 1; flex-direction: column; gap: var(--space-3, 12px); }
.usage-trend-metric-card :deep(.cs-metric-card__meta) { line-height: 1.65; }
.usage-trend-metric-card :deep(.cs-metric-card__value small) { font-weight: 500; color: var(--color-text-secondary); }
</style>
