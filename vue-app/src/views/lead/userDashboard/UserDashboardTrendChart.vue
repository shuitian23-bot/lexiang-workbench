<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import type { ECharts, EChartsOption } from 'echarts'
import FeedbackState from '@/components/content/FeedbackState.vue'
import type { UserDashboardTrendPoint } from '@/services/userDashboard'

const props = defineProps<{ rows: UserDashboardTrendPoint[] }>()
const host = ref<HTMLElement | null>(null)
const failed = ref(false)
const accessibleLabel = computed(() => `新增会员趋势，${props.rows[0]?.date || ''}至${props.rows[props.rows.length - 1]?.date || ''}`)
let chart: ECharts | null = null
let observer: ResizeObserver | null = null
let active = false
let disposed = false
let generation = 0

function render() {
  if (!active || !chart || !host.value) return
  const styles = getComputedStyle(host.value)
  const token = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback
  const option: EChartsOption = {
    animation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    color: [
      token('--chart-1', '#3F78C5'),
      token('--chart-2', '#3F9EAD'),
      token('--chart-3', '#58A86A'),
      token('--chart-4', '#C89532')
    ],
    textStyle: { fontFamily: styles.fontFamily, color: token('--color-text-secondary', '#646A73') },
    tooltip: { trigger: 'axis', confine: true, valueFormatter: value => `${Number(value).toLocaleString('zh-CN')} 人` },
    legend: { bottom: 0, left: 'center', itemWidth: 18, itemHeight: 8, itemGap: 18, textStyle: { fontSize: 11 } },
    grid: { left: 8, right: 16, top: 16, bottom: 56, containLabel: true },
    xAxis: {
      type: 'category', boundaryGap: false, data: props.rows.map(row => row.date),
      axisTick: { show: false }, axisLabel: { hideOverlap: true, formatter: (value: string) => value.slice(5) },
      axisLine: { lineStyle: { color: token('--chart-axis', '#9AA3AF') } }
    },
    yAxis: {
      type: 'value', minInterval: 1,
      axisLabel: { color: token('--color-text-tertiary', '#8B95A5') },
      splitLine: { lineStyle: { color: token('--chart-grid', '#E5E8EC'), type: 'dashed' } }
    },
    series: [
      { name: '会员总数', key: 'totalMembers' },
      { name: '钻石会员', key: 'diamondMembers' },
      { name: '白银会员', key: 'silverMembers' },
      { name: '黄金会员', key: 'goldMembers' }
    ].map(item => ({
      name: item.name,
      type: 'line',
      data: props.rows.map(row => row[item.key as keyof UserDashboardTrendPoint]),
      smooth: true,
      symbol: 'circle',
      showSymbol: true,
      symbolSize: 5,
      lineStyle: { width: 2 },
      areaStyle: { opacity: 0.08 }
    }))
  }
  chart.setOption(option, { notMerge: true })
}

async function activate() {
  if (active || disposed) return
  active = true
  const current = ++generation
  await nextTick()
  try {
    if (!chart) {
      const runtime = await import('echarts')
      if (!active || disposed || current !== generation || !host.value) return
      chart = runtime.init(host.value)
    }
    if (!active || disposed || current !== generation || !host.value) return
    failed.value = false
    render()
    chart.resize()
    observer ??= new ResizeObserver(() => chart?.resize())
    observer.observe(host.value)
  } catch {
    if (active && !disposed && current === generation) failed.value = true
  }
}

function deactivate() {
  active = false
  generation += 1
  observer?.disconnect()
}

function retry() {
  deactivate()
  chart?.dispose()
  chart = null
  failed.value = false
  void activate()
}

watch(() => props.rows, render, { deep: true })
onMounted(activate)
onActivated(activate)
onDeactivated(deactivate)
onBeforeUnmount(() => {
  disposed = true
  deactivate()
  chart?.dispose()
  chart = null
  observer = null
})
</script>

<template>
  <div class="user-trend-chart">
    <div ref="host" class="user-trend-chart__host" role="img" :aria-label="accessibleLabel" :aria-hidden="failed || undefined"></div>
    <FeedbackState v-if="failed" class="user-chart-error" state="error" title="趋势图加载失败" description="可重试加载，其他会员指标仍可查看。">
      <template #action><button type="button" class="btn btn-secondary" @click="retry">重试</button></template>
    </FeedbackState>
  </div>
</template>

<style scoped>
.user-trend-chart { position: relative; width: 100%; min-width: 0; height: 320px; color: var(--color-text-secondary); font-family: var(--font-body); font-size: var(--text-xs, 12px); }
.user-trend-chart__host { width: 100%; height: 100%; min-width: 0; }
.user-chart-error { position: absolute; inset: 0; background: var(--color-surface); }
</style>
