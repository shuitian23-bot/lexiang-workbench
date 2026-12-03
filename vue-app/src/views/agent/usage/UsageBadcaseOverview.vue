<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import DataTable from '@/components/content/DataTable.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import MetricCard from '@/components/content/MetricCard.vue'
import MetricGrid from '@/components/content/MetricGrid.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import { BADCASE_PRIORITY_ORDER, BADCASE_URGENCY, summarizeBadcases } from '@/domain/badcaseOverview'
import { isDemoResultContacts, loadResultContacts, RESULT_CONTACTS_UPDATED } from '@/services/resultContacts'

const router = useRouter()
const summary = shallowRef<ReturnType<typeof summarizeBadcases> | null>(null)
const loading = ref(true)
const loadError = ref(false)
const count = (value: number) => value.toLocaleString('zh-CN')
const rate = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1)}%`
const description = isDemoResultContacts
  ? '按当前可查看的全部 Badcase 统计 · 当前浏览器演示'
  : '按当前可查看的全部 Badcase 统计'
const priorityRows = computed(() => BADCASE_PRIORITY_ORDER.map(priority => {
  const row = summary.value?.priorities.find(item => item.priority === priority)
  return { priority, open: row?.open ?? 0, resolved: row?.resolved ?? 0, total: row?.total ?? 0 }
}))
const urgentTotals = computed(() => priorityRows.value
  .filter(row => row.priority === 'p00' || row.priority === 'p0' || row.priority === 'p1')
  .reduce((group, row) => ({ total: group.total + row.total, resolved: group.resolved + row.resolved }), { total: 0, resolved: 0 }))
const pmColumns = [
  { key: 'name', label: 'PM（Skill 创建者）', width: '160px' },
  { key: 'total', label: '总数', align: 'right' as const, format: formatCount },
  { key: 'pending', label: '待处理', align: 'right' as const, format: formatCount },
  { key: 'processing', label: '处理中', align: 'right' as const, format: formatCount },
  { key: 'resolved', label: '已解决', align: 'right' as const, format: formatCount },
  { key: 'resolutionRate', label: '解决率', align: 'right' as const },
  { key: 'urgentOpen', label: '紧急未解决', align: 'right' as const, width: '100px', format: formatCount },
  { key: 'highestOpenPriority', label: '最高未解决优先级', width: '160px' },
  { key: 'actions', label: '操作', align: 'right' as const, width: '105px' },
]
let request: AbortController | null = null
let active = false

function formatCount(value: unknown) { return typeof value === 'number' ? count(value) : '—' }
function fraction(resolved: number, total: number) { return total > 0 ? resolved / total : null }

function openRecords(id?: string) {
  void router.replace({ query: { view: 'contacts', ...(id ? { badcasePm: id } : {}) } })
}

async function refresh() {
  request?.abort()
  const current = new AbortController()
  request = current
  loading.value = true
  loadError.value = false
  try {
    const records = await loadResultContacts(current.signal)
    if (current.signal.aborted) return
    if (!Array.isArray(records)) throw new TypeError('Invalid Badcase overview records')
    summary.value = summarizeBadcases(records)
  } catch {
    if (!current.signal.aborted) loadError.value = true
  } finally {
    if (request === current) {
      request = null
      loading.value = false
    }
  }
}

function refreshWhenVisible() {
  if (!document.hidden && !request) void refresh()
}

function activate() {
  if (active) return
  active = true
  window.addEventListener(RESULT_CONTACTS_UPDATED, refresh)
  window.addEventListener('focus', refreshWhenVisible)
  document.addEventListener('visibilitychange', refreshWhenVisible)
  void refresh()
}

function deactivate() {
  if (!active) return
  active = false
  window.removeEventListener(RESULT_CONTACTS_UPDATED, refresh)
  window.removeEventListener('focus', refreshWhenVisible)
  document.removeEventListener('visibilitychange', refreshWhenVisible)
  request?.abort()
  request = null
  summary.value = null
  loading.value = true
  loadError.value = false
}

onMounted(activate)
onActivated(activate)
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
</script>

<template>
  <section class="badcase-overview" data-flow-role="summary" aria-label="Badcase 处理概览" :aria-busy="loading">
    <SectionHeader title="Badcase 处理概览" :description="description">
      <template #actions><button type="button" class="btn btn-secondary" @click="openRecords()">查看 Badcase 记录</button></template>
    </SectionHeader>
    <FeedbackState v-if="!summary && loading" state="loading" title="正在读取 Badcase 处理情况" />
    <FeedbackState v-else-if="!summary" state="error" title="Badcase 处理概览暂时无法读取">
      <template #action><button type="button" class="btn btn-secondary" @click="refresh">重试</button></template>
    </FeedbackState>
    <template v-else>
      <div v-if="loadError" class="badcase-overview-error" role="alert">
        <span>刷新失败。当前显示上次读取的统计。</span>
        <button type="button" class="btn btn-secondary" @click="refresh">重试</button>
      </div>
      <MetricGrid :columns="4" role="group" aria-label="Badcase 处理指标">
        <MetricCard label="解决率" :value="rate(summary.resolutionRate)" :meta="`${count(summary.resolved)} / ${count(summary.total)} 条已解决`" primary />
        <MetricCard label="待处理" :value="count(summary.pending)" unit="条" />
        <MetricCard label="处理中" :value="count(summary.processing)" unit="条" />
        <MetricCard label="紧急未解决" :value="count(summary.urgentOpen)" unit="条" meta="P00、P0、P1 待处理及处理中" />
      </MetricGrid>
      <section class="badcase-overview-priorities">
        <SectionHeader
          title="按优先级处理"
          :heading-level="3"
          :description="`P00、P0、P1 已解决 ${count(urgentTotals.resolved)} / ${count(urgentTotals.total)} 条 · 解决率 ${rate(fraction(urgentTotals.resolved, urgentTotals.total))}`"
        />
        <ul class="badcase-priority-counts" aria-label="各优先级处理统计">
          <li v-for="row in priorityRows" :key="row.priority">
            <StatusTag :tone="BADCASE_URGENCY[row.priority].tone">{{ BADCASE_URGENCY[row.priority].label }}</StatusTag>
            <strong>未解决 {{ count(row.open) }} 条</strong>
            <span>已解决 {{ count(row.resolved) }} / {{ count(row.total) }} 条 · {{ rate(fraction(row.resolved, row.total)) }}</span>
          </li>
        </ul>
      </section>
      <ListSurface>
        <template #toolbar>
          <SectionHeader
            title="PM 处理状态"
            :heading-level="3"
            description="PM 按 Skill 创建者统计。同一条记录在每位创建者处各计一次，整体按 Badcase 编号去重。"
          />
        </template>
        <DataTable v-if="summary.pmRows.length" :columns="pmColumns" :rows="summary.pmRows" row-key="id" caption="PM 的 Badcase 处理状态">
          <template #cell-resolutionRate="{ row }">{{ rate(row.resolutionRate) }}</template>
          <template #cell-highestOpenPriority="{ row }">
            <StatusTag v-if="row.highestOpenPriority !== null" :tone="BADCASE_URGENCY[row.highestOpenPriority].tone">
              {{ BADCASE_URGENCY[row.highestOpenPriority].label }}
            </StatusTag>
            <span v-else>—</span>
          </template>
          <template #cell-actions="{ row }">
            <button type="button" class="badcase-overview-link" :aria-label="`查看 ${row.name} 的问题`" @click="openRecords(row.id)">查看问题</button>
          </template>
        </DataTable>
        <FeedbackState v-else state="empty" title="暂无 Badcase 记录" />
      </ListSurface>
    </template>
  </section>
</template>

<style scoped>
.badcase-overview {
  display: grid;
  align-content: start;
  gap: var(--space-4, 16px);
  min-width: 0;
  padding: var(--space-4, 16px);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}
.badcase-overview-priorities { display: grid; gap: var(--space-3, 12px); min-width: 0; }
.badcase-priority-counts { display: flex; flex-wrap: wrap; gap: var(--space-2, 8px); padding: 0; margin: 0; list-style: none; }
.badcase-priority-counts li {
  display: grid;
  justify-items: start;
  align-content: start;
  gap: var(--space-1, 4px);
  padding: var(--space-2, 8px) var(--space-3, 12px);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
}
.badcase-priority-counts li > span:last-child { color: var(--color-text-secondary); font-size: var(--text-xs, 12px); }
.badcase-overview-error { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-3, 12px); color: var(--color-danger); }
.badcase-overview-link { border: 0; padding: var(--space-1, 4px); background: transparent; color: var(--color-primary); font: inherit; white-space: nowrap; cursor: pointer; }
.badcase-overview-link:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
</style>
