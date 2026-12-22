<script setup lang="ts">
import { computed, nextTick, onDeactivated, ref, watch } from 'vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import ContentTabs from '@/components/content/ContentTabs.vue'
import DataTable from '@/components/content/DataTable.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import FilterField from '@/components/content/FilterField.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import Pagination from '@/components/content/Pagination.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import { vModalOverflowState } from '@/directives/modalOverflowState'
import { describeSchedule, formatScheduleTime } from '@/services/scheduleClock'
import { trialScope } from '@/services/scheduleTrial'
import { taskStatus, type ScheduledTask } from '@/services/scheduledTasks'
import { useAIStore } from '@/stores/ai'
import { useScheduledTasksStore } from '@/stores/scheduledTasks'

const store = useScheduledTasksStore()
const ai = useAIStore()
const query = ref('')
const tab = ref('全部')
const page = ref(1)
const pageSize = 10
const dialog = ref<HTMLDialogElement>()
const selectedId = ref('')
const selected = computed(() => store.tasks.find(item => item.id === selectedId.value))
const columns = [
  { key: 'title', label: '任务名称' },
  { key: 'status', label: '状态', width: '104px' },
  { key: 'rule', label: '执行计划' },
  { key: 'nextAt', label: '下次执行' },
  { key: 'lastRun', label: '最近执行' }
]
const matching = computed(() => {
  const search = query.value.trim().toLowerCase()
  return store.tasks.filter(item => [item.id, item.title, item.instruction].some(value => value.toLowerCase().includes(search)))
})
const tabs = computed(() => ['全部', '进行中', '已完成', '已取消'].map(key => ({
  key, label: key, count: matching.value.filter(item => key === '全部' || taskStatus(item) === key).length
})))
const filtered = computed(() => matching.value.filter(item => tab.value === '全部' || tab.value === taskStatus(item)))
const rows = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))
function tone(task: ScheduledTask) {
  return task.cancelledAt ? 'neutral' : task.nextAt ? 'primary' : 'success'
}
function resetFilters() {
  query.value = ''
  tab.value = '全部'
  page.value = 1
}
watch([tab, query], () => { page.value = 1 })
watch(() => filtered.value.length, count => { page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize))) })
watch(() => store.scope, () => {
  dialog.value?.close()
  selectedId.value = ''
  resetFilters()
})
onDeactivated(() => dialog.value?.close())
async function showTask(id: string) {
  selectedId.value = id
  await nextTick()
  if (selected.value) dialog.value?.showModal()
}
</script>

<template>
  <div class="scheduled-tasks page-flow">
    <ContentPageHeader title="我的定时任务" description="点击任务名称查看执行记录和结果。配置或取消任务，请在 AI 助手中完成。">
      <template #actions>
        <button type="button" class="btn btn-primary" @click="ai.startScheduleSetup()">用 AI 助手配置</button>
      </template>
    </ContentPageHeader>

    <ListSurface>
      <template #tabs>
        <ContentTabs v-model="tab" :items="tabs" label="任务状态" />
      </template>
      <template #toolbar>
        <div class="schedule-toolbar">
          <div class="schedule-search">
            <FilterField layout="placeholder" label="搜索任务名称或编号">
              <input v-model="query" type="search" placeholder="搜索任务名称或编号" />
            </FilterField>
          </div>
          <span>北京时间 · 本机演示</span>
        </div>
      </template>
      <FeedbackState v-if="store.error" state="error" title="暂时无法显示任务" :description="store.error">
        <template #action><button type="button" class="btn btn-secondary" @click="store.refresh()">重试</button></template>
      </FeedbackState>
      <DataTable v-else-if="rows.length" :columns="columns" :rows="rows" row-key="id" density="two-line" caption="我的定时任务">
        <template #cell-title="{ row }">
          <button type="button" class="schedule-link" aria-haspopup="dialog" @click="showTask(row.id)">{{ row.title }}</button>
          <small class="schedule-compact">{{ describeSchedule(row.rule) }}</small>
          <small v-if="row.nextAt" class="schedule-compact">下次 {{ formatScheduleTime(row.nextAt) }}</small>
          <small v-if="row.runs.length" class="schedule-compact">最近 {{ formatScheduleTime(row.runs[0].at) }}</small>
          <small class="schedule-id">{{ row.id }}{{ row.sample ? ' · 示例' : '' }}</small>
        </template>
        <template #cell-status="{ row }"><StatusTag :tone="tone(row)">{{ taskStatus(row) }}</StatusTag></template>
        <template #cell-rule="{ row }">{{ describeSchedule(row.rule) }}</template>
        <template #cell-nextAt="{ row }">
          <span class="schedule-time">{{ row.nextAt ? formatScheduleTime(row.nextAt) : '—' }}</span>
        </template>
        <template #cell-lastRun="{ row }">
          <span class="schedule-time">{{ row.runs.length ? formatScheduleTime(row.runs[0].at) : '尚未执行' }}</span>
        </template>
      </DataTable>
      <FeedbackState v-else state="filtered-empty" :title="query ? '没有匹配的任务' : '暂无' + (tab === '全部' ? '定时' : tab) + '任务'">
        <template v-if="query || tab !== '全部'" #action>
          <button type="button" class="btn btn-secondary" @click="resetFilters">查看全部</button>
        </template>
      </FeedbackState>
      <template v-if="filtered.length > pageSize && !store.error" #pagination>
        <Pagination v-model:page="page" :page-size="pageSize" :total="filtered.length" />
      </template>
    </ListSurface>
    <div class="schedule-help">
      <p>告诉 AI 助手任务内容和时间，核对试运行结果、数据范围和 Skill 后确认保存。可直接问“订单日报上次的结果”，或说“停用订单日报”。</p>
      <p>任务仅保存在当前浏览器。工作台打开时模拟执行，重新打开时补记到期记录，不会发送真实通知。</p>
    </div>

    <dialog
      ref="dialog" v-modal-overflow-state class="skill-hub-detail-panel schedule-dialog"
      aria-labelledby="scheduled-task-heading" aria-modal="true" @close="selectedId = ''"
    >
      <template v-if="selected">
        <header class="skill-hub-detail-head">
          <h2 id="scheduled-task-heading">{{ selected.title }}</h2>
          <button type="button" class="skill-hub-detail-close" aria-label="关闭任务详情" autofocus @click="dialog?.close()">×</button>
        </header>
        <div class="skill-hub-detail-body schedule-body" data-modal-scroll-region>
          <dl>
            <dt>任务编号</dt><dd>{{ selected.id }}{{ selected.sample ? ' · 示例' : '' }}</dd>
            <dt>任务状态</dt><dd><StatusTag :tone="tone(selected)">{{ taskStatus(selected) }}</StatusTag></dd>
            <dt>任务内容</dt><dd>{{ selected.instruction }}</dd>
            <dt>执行计划</dt><dd>{{ describeSchedule(selected.rule) }} · 北京时间{{ selected.rule.kind === 'weekdays' ? '（周一至周五）' : '' }}</dd>
            <dt>创建时间</dt><dd>{{ formatScheduleTime(selected.createdAt) }}</dd>
            <template v-if="selected.cancelledAt">
              <dt>取消时间</dt><dd>{{ formatScheduleTime(selected.cancelledAt) }}</dd>
            </template>
            <template v-if="selected.nextAt">
              <dt>下次执行</dt><dd>{{ formatScheduleTime(selected.nextAt) }}</dd>
            </template>
          </dl>
          <template v-if="selected.approvedTrial">
            <SectionHeader title="已确认的试运行" description="试运行仅用于核对，不计入正式执行记录。" />
            <dl>
              <dt>试运行时间</dt><dd>{{ formatScheduleTime(selected.approvedTrial.at) }}</dd>
              <dt>试运行结果</dt><dd>{{ selected.approvedTrial.output }}</dd>
              <dt>执行数据范围</dt><dd>{{ trialScope(selected.approvedTrial) }}</dd>
              <dt>调用的 Skill</dt><dd>{{ selected.approvedTrial.skills.join('、') }}（模拟）</dd>
            </dl>
          </template>
          <SectionHeader title="执行记录" description="保留最近 20 次模拟执行结果，所有数据均为演示。" />
          <ol v-if="selected.runs.length" class="schedule-runs">
            <li v-for="run in selected.runs" :key="run.at">
              <time>{{ formatScheduleTime(run.at) }}</time>
              <StatusTag tone="success">已完成</StatusTag>
              <p>{{ run.output }}</p>
            </li>
          </ol>
          <p v-else>暂无执行记录</p>
          <p v-if="selected.nextAt" class="schedule-help">要停止这项任务，请对 AI 助手说“取消定时任务 {{ selected.id }}”，核对后回复“确认取消”。</p>
        </div>
        <form method="dialog" class="skill-hub-detail-foot">
          <button type="submit" class="btn btn-secondary">关闭</button>
        </form>
      </template>
    </dialog>
  </div>
</template>

<style scoped>
.scheduled-tasks {
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--space-4, 16px);
  min-width: 0;
  padding: 0;
}
.schedule-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2, 8px);
}
.schedule-search { width: min(100%, 320px); }
.schedule-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  text-align: left;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.schedule-link:hover { text-decoration: underline; }
.schedule-link:focus-visible { outline: 2px solid var(--color-primary); }
.schedule-compact { display: none; }
@container (max-width: 719px) {
  .scheduled-tasks :deep(.cs-data-table) { min-width: 0; }
  .scheduled-tasks :deep([data-column='lastRun']),
  .scheduled-tasks :deep([data-column='nextAt']),
  .scheduled-tasks :deep([data-column='rule']) { display: none; }
  .schedule-compact { display: block; color: var(--color-text-secondary); font-size: var(--text-xs, 12px); line-height: 1.65; }
}
.schedule-id { display: block; margin-top: var(--space-1, 4px); }
.schedule-time { white-space: nowrap; font-variant-numeric: tabular-nums; }
.schedule-help, .schedule-toolbar, .schedule-id {
  color: var(--color-text-secondary);
  font-size: var(--text-xs, 12px);
  line-height: 1.75;
}
.schedule-help p, .schedule-body p { margin: 0; }
.schedule-dialog {
  position: fixed;
  inset: 0;
  width: min(640px, calc(100% - 32px));
  max-height: calc(100dvh - 48px);
  margin: auto;
  padding: 0;
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-lg);
  color: var(--color-text);
  background: var(--color-surface);
  box-shadow: var(--shadow-lg);
}
.schedule-dialog:not([open]) { display: none; }
.schedule-dialog::backdrop { background: var(--color-overlay, color-mix(in srgb, var(--color-text) 40%, transparent)); }
.schedule-dialog h2 { padding-inline-end: var(--space-6, 24px); font-size: var(--text-lg, 18px); overflow-wrap: anywhere; }
.schedule-body {
  display: grid;
  gap: var(--space-4, 16px);
  padding: var(--space-5, 20px) var(--space-6, 24px);
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: var(--text-sm, 13px);
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.schedule-body dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-2, 8px) var(--space-5, 20px);
  margin: 0;
}
.schedule-body dt { color: var(--color-text-secondary); }
.schedule-body dd { margin: 0; }
.schedule-runs { list-style: none; margin: 0; padding: 0; }
.schedule-runs li {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1, 4px) var(--space-3, 12px);
  padding-block: var(--space-3, 12px);
  border-top: 1px solid var(--color-border-subtle);
}
.schedule-runs p { flex-basis: 100%; }
.schedule-runs time { font-weight: 500; }
</style>
