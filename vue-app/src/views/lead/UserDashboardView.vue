<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import FilterField from '@/components/content/FilterField.vue'
import MetricCard from '@/components/content/MetricCard.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import UserDashboardDonutChart from '@/views/lead/userDashboard/UserDashboardDonutChart.vue'
import UserDashboardTrendChart from '@/views/lead/userDashboard/UserDashboardTrendChart.vue'
import {
  USER_DASHBOARD_PERIODS,
  USER_SCORE_COLORS,
  createDefaultUserDashboardRange,
  queryUserDashboard,
  resolveUserDashboardPeriodRange,
  type UserDashboardData,
  type UserDashboardPeriod
} from '@/services/userDashboard'

const period = ref<UserDashboardPeriod>('week')
const draftRange = reactive(createDefaultUserDashboardRange())
const activeRange = reactive({ ...draftRange })
const initialResult = queryUserDashboard(activeRange)
const dashboard = ref<UserDashboardData | null>(initialResult.data)
const errorMessage = ref('')

const formatNumber = (value: number) => value.toLocaleString('zh-CN')
const activeRangeLabel = computed(() => `${activeRange.startDate} 至 ${activeRange.endDate}`)

function syncPeriodRange() {
  const range = resolveUserDashboardPeriodRange(period.value)
  draftRange.startDate = range.startDate
  draftRange.endDate = range.endDate
}

function submitQuery() {
  const result = queryUserDashboard(draftRange)
  errorMessage.value = result.error
  if (!result.data) return
  Object.assign(activeRange, draftRange)
  dashboard.value = result.data
}

function resetQuery() {
  period.value = 'week'
  Object.assign(draftRange, createDefaultUserDashboardRange())
  submitQuery()
}
</script>

<template>
  <main class="user-dashboard-page">
    <ContentPageHeader title="用户看板" description="使用演示数据查看会员规模、增长趋势、等级与评分分布。" />

    <form class="user-dashboard-filter standard-filter-surface workbench-list-filter-grid" data-filter-layout data-filter-inline-actions @submit.prevent="submitQuery">
      <FilterField label="统计周期" layout="stacked" data-filter-condition>
        <select v-model="period" aria-label="统计周期" @change="syncPeriodRange">
          <option v-for="item in USER_DASHBOARD_PERIODS" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </FilterField>
      <div class="user-dashboard-range" data-filter-condition data-filter-span="2">
        <FilterField label="开始日期" layout="stacked">
          <input v-model="draftRange.startDate" type="date" aria-label="开始日期" />
        </FilterField>
        <FilterField label="结束日期" layout="stacked">
          <input v-model="draftRange.endDate" type="date" aria-label="结束日期" />
        </FilterField>
      </div>
      <div class="user-dashboard-filter__actions" data-filter-actions>
        <button type="submit" class="btn btn-primary">查询</button>
        <button type="button" class="btn btn-secondary" @click="resetQuery">重置</button>
      </div>
      <p v-if="errorMessage" class="user-dashboard-filter__error" role="alert">{{ errorMessage }}</p>
    </form>

    <FeedbackState v-if="!dashboard" state="empty" title="暂无用户看板数据" description="请调整时间范围后重新查询。" />

    <div v-else class="user-dashboard-grid">
      <section class="user-dashboard-panel user-dashboard-panel--wide">
        <SectionHeader title="会员概览" description="当前筛选范围内的核心会员指标。">
          <template #meta>{{ activeRangeLabel }}</template>
        </SectionHeader>
        <div class="user-dashboard-metrics">
          <MetricCard label="企业会员数" :value="formatNumber(dashboard.overview.enterpriseMembers)" />
          <MetricCard label="昨日新增会员数" :value="formatNumber(dashboard.overview.newMembersYesterday)" />
          <MetricCard label="昨日升级钻石企业会员数" :value="formatNumber(dashboard.overview.upgradedDiamondYesterday)" />
          <MetricCard label="昨日下单用户数" :value="formatNumber(dashboard.overview.orderingUsersYesterday)" />
        </div>
      </section>

      <section class="user-dashboard-panel user-dashboard-panel--wide">
        <SectionHeader title="新增会员趋势" description="会员总数及主要等级会员的新增变化。">
          <template #meta>{{ activeRangeLabel }}</template>
        </SectionHeader>
        <UserDashboardTrendChart :rows="dashboard.trend" />
      </section>

      <section class="user-dashboard-panel">
        <SectionHeader title="等级概览" description="钻石、白银和黄金会员的结构分布。" />
        <UserDashboardDonutChart title="等级概览" :items="dashboard.levelDistribution" />
      </section>

      <section class="user-dashboard-panel">
        <SectionHeader title="会员评分分布" description="评分区间与线索看板保持一致。" />
        <UserDashboardDonutChart title="会员评分分布" :items="dashboard.scoreDistribution" :colors="USER_SCORE_COLORS" />
      </section>
    </div>
  </main>
</template>

<style scoped>
.user-dashboard-page {
  container-type: inline-size;
  display: grid;
  gap: var(--space-4, 16px);
  min-width: 0;
  overflow-x: clip;
}

.user-dashboard-filter {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3, 12px);
  align-items: end;
  min-width: 0;
}

.user-dashboard-range {
  display: grid;
  grid-column: span 2;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2, 8px);
  min-width: 0;
}

.user-dashboard-filter__actions {
  display: flex;
  grid-column: -2 / -1;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2, 8px);
}
.user-dashboard-filter__error { grid-column: 1 / -1; margin: 0; color: var(--color-danger); font-size: var(--text-sm, 13px); }

.user-dashboard-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4, 16px);
  min-width: 0;
}

.user-dashboard-panel {
  display: grid;
  align-content: start;
  gap: var(--space-4, 16px);
  min-width: 0;
  padding: var(--space-4, 16px);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.user-dashboard-panel--wide {
  grid-column: 1 / -1;
}

.user-dashboard-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-kpi-gap, 14px);
  min-width: 0;
}

.user-dashboard-metrics > :deep(.cs-metric-card:nth-child(1)) { background: var(--info-grad-blue); border-color: var(--info-border-blue); }
.user-dashboard-metrics > :deep(.cs-metric-card:nth-child(2)) { background: var(--info-grad-cyan); border-color: var(--info-border-cyan); }
.user-dashboard-metrics > :deep(.cs-metric-card:nth-child(3)) { background: var(--info-grad-indigo); border-color: var(--info-border-indigo); }
.user-dashboard-metrics > :deep(.cs-metric-card:nth-child(4)) { background: var(--info-grad-purple); border-color: var(--info-border-purple); }

@container (max-width: 1039px) {
  .user-dashboard-filter { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .user-dashboard-filter__actions { grid-column: 1 / -1; }
  .user-dashboard-grid { grid-template-columns: minmax(0, 1fr); }
  .user-dashboard-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@container (max-width: 719px) {
  .user-dashboard-filter,
  .user-dashboard-metrics { grid-template-columns: minmax(0, 1fr); }
  .user-dashboard-range { grid-column: span 1; }
  .user-dashboard-filter__actions .btn { flex: 1 1 112px; }
}

@container (max-width: 400px) {
  .user-dashboard-range { grid-template-columns: minmax(0, 1fr); }
}
</style>
