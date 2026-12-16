<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import type { ECharts, EChartsOption } from 'echarts'
import FeedbackState from '@/components/content/FeedbackState.vue'
import type { UserDashboardDistributionItem } from '@/services/userDashboard'

const props = withDefaults(defineProps<{ title: string; items: UserDashboardDistributionItem[]; colors?: readonly string[] }>(), { colors: undefined })
const host = ref<HTMLElement | null>(null)
const failed = ref(false)
const accessibleLabel = computed(() => `${props.title}：${props.items.map(item => `${item.name}${item.value}人`).join('，')}`)
let chart: ECharts | null = null
let observer: ResizeObserver | null = null
let active = false
let disposed = false
let generation = 0

function render() {
  if (!active || !chart || !host.value) return
  const styles = getComputedStyle(host.value)
  const token = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback
  const palette = props.colors?.length ? [...props.colors] : [
    token('--chart-1', '#3F78C5'), token('--chart-2', '#3F9EAD'), token('--chart-3', '#58A86A'),
    token('--chart-4', '#C89532'), token('--chart-5', '#9070C3')
  ]
  const option: EChartsOption = {
    animation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    color: palette,
    textStyle: { fontFamily: styles.fontFamily, color: token('--color-text-secondary', '#646A73') },
    tooltip: { trigger: 'item', confine: true, formatter: '{b}：{c}人（{d}%）' },
    legend: { orient: 'vertical', right: '2%', top: 'center', itemWidth: 14, itemHeight: 10, itemGap: 14, textStyle: { fontSize: 11 } },
    series: [{
      name: props.title,
      type: 'pie',
      radius: ['48%', '70%'],
      center: ['38%', '52%'],
      avoidLabelOverlap: true,
      label: { show: true, formatter: '{b}\n{c}人', fontSize: 11 },
      labelLine: { length: 10, length2: 8 },
      data: props.items
    }]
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

watch(() => [props.items, props.colors], render, { deep: true })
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
  <div class="user-donut-chart">
    <div ref="host" class="user-donut-chart__host" role="img" :aria-label="accessibleLabel" :aria-hidden="failed || undefined"></div>
    <FeedbackState v-if="failed" class="user-chart-error" state="error" title="分布图加载失败" description="可重试加载，其他会员指标仍可查看。">
      <template #action><button type="button" class="btn btn-secondary" @click="retry">重试</button></template>
    </FeedbackState>
  </div>
</template>

<style scoped>
.user-donut-chart { position: relative; width: 100%; min-width: 0; height: 320px; color: var(--color-text-secondary); font-family: var(--font-body); font-size: var(--text-xs, 12px); }
.user-donut-chart__host { width: 100%; height: 100%; min-width: 0; }
.user-chart-error { position: absolute; inset: 0; background: var(--color-surface); }
</style>
