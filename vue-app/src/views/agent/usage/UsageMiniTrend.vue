<script setup lang="ts">
import { computed, getCurrentInstance, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatUsageMiniTrendValue, getUsageMiniTrend, getUsageMiniTrendIndex, getUsageTrendValue } from '@/domain/usageMiniTrend.js'

type TrendRow = { date: string; [key: string]: number | string | null | undefined }
const props = withDefaults(defineProps<{
  rows: TrendRow[]; series: { key: string; label: string }[]; label: string; sourceLabel: string
  format?: 'number' | 'decimal' | 'percent'; tone?: 'blue' | 'purple' | 'green' | 'slate'
}>(), { format: 'number', tone: 'blue' })
const plot = ref<HTMLElement | null>(null)
const plotWidth = ref(260)
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!plot.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width > 20) plotWidth.value = Math.round(entry.contentRect.width)
  })
  observer.observe(plot.value)
})
onBeforeUnmount(() => observer?.disconnect())

const dateLabels = computed(() => [props.rows[0]?.date, props.rows[props.rows.length - 1]?.date].filter((date): date is string => Boolean(date)))
const displayRows = computed(() => props.rows.map(row => {
  const projected = { ...row }
  for (const entry of props.series) projected[entry.key] = getUsageTrendValue(row[entry.key])
  return projected
}))
const model = computed(() => getUsageMiniTrend(props.series.map(entry => ({ ...entry, values: displayRows.value.map(row => row[entry.key]) })), plotWidth.value))
const description = computed(() => `${props.label}，${props.rows[0]?.date || '暂无日期'} 至 ${props.rows[props.rows.length - 1]?.date || '暂无日期'}，${props.sourceLabel}，${props.series.map(entry => entry.label).join('、')}`)
const activeIndex = ref<number | null>(null)
const chartId = `usage-mini-${getCurrentInstance()?.uid ?? 0}`
const tooltipId = `${chartId}-tooltip`
const activeRow = computed(() => activeIndex.value == null ? null : displayRows.value[activeIndex.value] ?? null)
const activePoints = computed(() => model.value.series.flatMap((entry, seriesIndex) => {
  const point = entry.segments.flatMap(segment => segment.points).find(item => item.index === activeIndex.value)
  return point ? [{ ...point, key: entry.key, seriesIndex }] : []
}))
const activeX = computed(() => activePoints.value[0]?.x ?? 0)
const tooltipStyle = computed(() => activeIndex.value != null && activeIndex.value > (props.rows.length - 1) / 2
  ? { right: 'var(--space-1, 4px)' } : { left: 'var(--space-1, 4px)' })
function color(index: number) {
  return props.series.length > 1 ? index % 2 === 0 ? 'var(--chart-1, var(--color-primary))' : 'var(--chart-3, var(--color-success))' : 'var(--usage-mini-color)'
}
function clearActive() { activeIndex.value = null }
function onPointerMove(event: PointerEvent) {
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  activeIndex.value = bounds.width > 0 ? getUsageMiniTrendIndex((event.clientX - bounds.left) / bounds.width * plotWidth.value, props.rows.length, plotWidth.value) : null
}
function onFocus() { if (model.value.hasData && props.rows.length) activeIndex.value = props.rows.length - 1 }
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); clearActive(); return }
  if (!model.value.hasData || !props.rows.length || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const current = activeIndex.value ?? props.rows.length - 1
  activeIndex.value = event.key === 'Home' ? 0 : event.key === 'End' ? props.rows.length - 1
    : Math.max(0, Math.min(props.rows.length - 1, current + (event.key === 'ArrowLeft' ? -1 : 1)))
}
watch(() => [props.rows, props.series, props.format, props.sourceLabel, props.label], clearActive, { deep: true, flush: 'sync' })
</script>

<template>
  <div class="usage-mini-trend" :class="`usage-mini-tone-${tone}`">
    <div ref="plot" class="usage-mini-plot">
      <div v-if="model.hasData" class="usage-mini-canvas" tabindex="0" role="group" :aria-label="`${description}；左右方向键逐日查看，Home和End到首尾，Escape关闭读数`" :aria-describedby="activeRow ? tooltipId : undefined" @pointerenter="onPointerMove" @pointermove="onPointerMove" @pointerleave="clearActive" @focus="onFocus" @blur="clearActive" @keydown="onKeydown">
        <svg class="usage-mini-svg" :viewBox="`0 0 ${plotWidth} 84`" role="img" :aria-label="description">
          <title>{{ description }}</title>
          <defs>
            <linearGradient
              v-for="(entry, index) in model.series"
              :id="`${chartId}-area-${index}`"
              :key="entry.key"
              x1="0" y1="0" x2="0" y2="1"
              :style="{ color: color(index) }"
            >
              <stop offset="0%" stop-color="currentColor" stop-opacity="0.16" />
              <stop offset="100%" stop-color="currentColor" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          <g class="usage-mini-grid" aria-hidden="true">
            <line v-for="y in [12, 42, 72]" :key="y" x1="10" :x2="plotWidth - 10" :y1="y" :y2="y" vector-effect="non-scaling-stroke" />
          </g>
          <g v-for="(entry, seriesIndex) in model.series" :key="entry.key" :style="{ color: color(seriesIndex) }">
            <g v-for="(segment, segmentIndex) in entry.segments" :key="segmentIndex">
              <path v-if="segment.areaPath" class="usage-mini-area" :d="segment.areaPath" :fill="`url(#${chartId}-area-${seriesIndex})`" />
              <path class="usage-mini-line" :d="segment.linePath" vector-effect="non-scaling-stroke" />
            </g>
            <circle v-for="marker in entry.markers" :key="marker.index" class="usage-mini-point" :cx="marker.x" :cy="marker.y" r="3" vector-effect="non-scaling-stroke"><title>{{ rows[marker.index]?.date }} · {{ entry.label }} {{ formatUsageMiniTrendValue(marker.value, format) }}</title></circle>
          </g>
          <g v-if="activeRow" class="usage-mini-hover" aria-hidden="true">
            <line class="usage-mini-hover-line" :x1="activeX" :x2="activeX" y1="10" y2="72" vector-effect="non-scaling-stroke" />
            <circle v-for="point in activePoints" :key="point.key" class="usage-mini-hover-point" :style="{ color: color(point.seriesIndex) }" :cx="point.x" :cy="point.y" r="3.5" vector-effect="non-scaling-stroke" />
          </g>
        </svg>
        <div v-if="activeRow" :id="tooltipId" class="usage-mini-tooltip" :style="tooltipStyle" role="tooltip" aria-live="polite" aria-atomic="true">
          <strong class="usage-mini-tooltip-date">{{ activeRow.date }}</strong>
          <dl><div v-for="(entry, index) in series" :key="entry.key"><dt><i aria-hidden="true" :style="{ color: color(index) }"></i>{{ entry.label }}</dt><dd>{{ formatUsageMiniTrendValue(activeRow[entry.key], format) }}</dd></div></dl>
        </div>
      </div>
      <div v-else class="usage-mini-empty" role="img" :aria-label="`${description}，暂无趋势数据`">暂无趋势数据</div>
    </div>
    <div v-if="model.hasData" class="usage-mini-footer">
      <span class="usage-mini-date" aria-hidden="true">{{ dateLabels[0]?.slice(5) }}</span>
      <div v-if="series.length > 1" class="usage-mini-legend" aria-label="趋势图例">
        <span v-for="(entry, index) in series" :key="entry.key"><i aria-hidden="true" :style="{ color: color(index) }"></i>{{ entry.label }}</span>
      </div>
      <span v-if="dateLabels[0] !== dateLabels[1]" class="usage-mini-date usage-mini-date-end" aria-hidden="true">{{ dateLabels[1]?.slice(5) }}</span>
    </div>
  </div>
</template>

<style scoped>
.usage-mini-trend { display: grid; grid-template-rows: auto minmax(var(--space-5, 20px), auto); gap: var(--space-1, 4px); min-width: 0; font-size: var(--text-xs, 12px); font-weight: 400; --usage-mini-color: var(--chart-1, var(--color-primary)); }
.usage-mini-tone-purple { --usage-mini-color: var(--chart-5, var(--color-primary)); }
.usage-mini-tone-green { --usage-mini-color: var(--chart-3, var(--color-success)); }
.usage-mini-tone-slate { --usage-mini-color: var(--chart-7, var(--color-text-secondary)); }
.usage-mini-plot { min-width: 0; border-radius: var(--radius-md, 8px); background: linear-gradient(180deg, var(--color-surface), color-mix(in srgb, var(--usage-mini-color) 5%, var(--color-surface))); }
.usage-mini-canvas { position: relative; min-width: 0; }
.usage-mini-canvas:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; border-radius: var(--radius-md); }
.usage-mini-svg { display: block; width: 100%; height: calc(var(--space-5, 20px) * 4 + var(--space-1, 4px)); }
.usage-mini-grid { stroke: var(--chart-grid, var(--color-border-subtle)); stroke-width: 1; stroke-dasharray: 3 3; }
.usage-mini-line { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.usage-mini-point, .usage-mini-hover-point { fill: var(--color-surface); stroke: currentColor; stroke-width: 2; }
.usage-mini-hover { pointer-events: none; }
.usage-mini-hover-line { stroke: var(--chart-axis, var(--color-text-tertiary)); stroke-width: 1; stroke-dasharray: 3 3; }
.usage-mini-tooltip { position: absolute; top: var(--space-1, 4px); z-index: 5; box-sizing: border-box; width: max-content; max-width: calc(100% - var(--space-2, 8px)); min-width: 0; padding: var(--space-2, 8px); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); box-shadow: var(--shadow-md); color: var(--color-text); font-size: var(--text-xs, 12px); font-weight: 400; line-height: 1.65; overflow-wrap: anywhere; pointer-events: none; }
.usage-mini-tooltip-date { display: block; font-weight: 600; }
.usage-mini-tooltip dl { display: grid; gap: var(--space-1, 4px); margin: var(--space-1, 4px) 0 0; }
.usage-mini-tooltip dl > div { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: var(--space-1, 4px) var(--space-3, 12px); min-width: 0; }
.usage-mini-tooltip dt { display: inline-flex; align-items: center; gap: var(--space-1, 4px); min-width: 0; }
.usage-mini-tooltip dd { max-width: 100%; min-width: 0; margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.usage-mini-tooltip i { flex: none; width: var(--space-2, 8px); height: var(--space-2, 8px); border-radius: var(--radius-pill, 9999px); background: currentColor; }
.usage-mini-empty { display: grid; min-height: calc(var(--space-5, 20px) * 4); place-items: center; color: var(--color-text-tertiary); font-size: var(--text-xs, 12px); }
.usage-mini-footer { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: var(--space-1, 4px); padding-inline: var(--space-2, 8px); }
.usage-mini-date { color: var(--color-text-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.usage-mini-date-end { grid-column: 3; }
.usage-mini-legend { grid-column: 2; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-1, 4px) var(--space-3, 12px); color: var(--color-text-secondary); font-size: var(--text-xs, 12px); }
.usage-mini-legend span { display: inline-flex; align-items: center; gap: var(--space-1, 4px); }
.usage-mini-legend i { width: var(--space-3, 12px); height: var(--space-1, 4px); border-radius: var(--radius-pill, 9999px); background: currentColor; }
</style>
