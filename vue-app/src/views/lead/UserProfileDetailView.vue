<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import MetricGrid from '@/components/content/MetricGrid.vue'
import MetricCard from '@/components/content/MetricCard.vue'
import ContentTabs from '@/components/content/ContentTabs.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import DataTable from '@/components/content/DataTable.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import { getUserProfileDetail } from '@/services/userProfileDetails'

type DetailTab = 'basic' | 'behavior' | 'score'

const route = useRoute()
const router = useRouter()
const activeTab = ref<DetailTab>('basic')
const lenovoId = computed(() => String(route.query.lenovoId || ''))
const detail = computed(() => getUserProfileDetail(lenovoId.value))
const tabs = [
  { key: 'basic', label: '基本信息' },
  { key: 'behavior', label: '用户行为' },
  { key: 'score', label: '打分日志' }
]

const recordColumns = [
  { key: 'salesItcode', label: 'Sales ITCode', width: '180px' },
  { key: 'calledAt', label: '外呼时间', width: '180px' },
  { key: 'connectionStatus', label: '接通状态', width: '140px' }
]

const leadRecordColumns = [
  { key: 'oneId', label: 'oneid', width: '180px' },
  { key: 'leadId', label: '线索编号', width: '160px' },
  { key: 'leadStatus', label: '线索状态', width: '120px' },
  { key: 'isOwner', label: '所属IS', width: '120px' },
  { key: 'leadQuality', label: 'leads质量', width: '220px' },
  { key: 'createdAt', label: '线索创建时间', width: '168px' }
]

const opportunityRecordColumns = [
  { key: 'opportunityId', label: '商机编号', width: '180px' },
  { key: 'stage', label: '商机阶段', width: '140px' },
  { key: 'isOwner', label: '所属IS', width: '120px' },
  { key: 'totalAmountWan', label: '商机总金额（万）', width: '168px', align: 'right' as const },
  { key: 'ca', label: '商机CA', width: '112px', align: 'right' as const },
  { key: 'expectedOrderAt', label: '预计落单时间', width: '140px' },
  { key: 'createdAt', label: '商机创建时间', width: '168px' }
]

const behaviorColumns = [
  { key: 'date', label: '行为日期', width: '120px' },
  { key: 'action', label: '行为类型', width: '120px' },
  { key: 'target', label: '访问对象', width: '140px' },
  { key: 'keyword', label: '内容', width: '220px' },
  { key: 'url', label: '访问路径', width: '260px' },
  { key: 'count', label: '次数', width: '80px', align: 'right' as const }
]

const scoreColumns = [
  { key: 'ruleName', label: '规则名称', width: '128px' },
  { key: 'scoreType', label: '评分类型', width: '120px' },
  { key: 'changeType', label: '加/减分', width: '96px' },
  { key: 'scoreValue', label: '分值', width: '80px', align: 'right' as const },
  { key: 'before', label: '调整前', width: '88px', align: 'right' as const },
  { key: 'after', label: '调整后', width: '88px', align: 'right' as const },
  { key: 'reason', label: '调整原因', width: '320px' },
  { key: 'operator', label: '操作人', width: '112px' },
  { key: 'createdAt', label: '记录时间', width: '168px' }
]

const formatCurrency = (value: number) => `¥${Number(value || 0).toLocaleString('zh-CN')}`

function goBack() {
  router.push('/lead/user-profiles')
}

onMounted(() => {
  document.title = `${lenovoId.value || '客户'}档案 - 联想门户工作台`
})
</script>

<template>
  <main class="profile-detail-page">
    <ContentPageHeader
      title="用户画像"
      :description="detail ? `Lenovo ID：${detail.profile.lenovoId} · ${detail.profile.company}` : `Lenovo ID：${lenovoId}`"
    >
      <template #actions><button class="btn btn-secondary" type="button" @click="goBack">返回用户档案</button></template>
    </ContentPageHeader>

    <template v-if="detail">
      <section class="profile-value-summary" aria-label="客户价值概览">
        <MetricGrid :columns="4" data-flow-role="summary">
          <MetricCard label="客户评分" :value="detail.overview.customerScore" primary />
          <MetricCard label="线索评分" :value="detail.overview.leadScore" />
          <MetricCard label="累计下单金额" :value="formatCurrency(detail.overview.orderAmount)" />
          <MetricCard label="企业分层" :value="detail.overview.enterpriseTier" />
        </MetricGrid>
      </section>

      <section class="enterprise-section" aria-labelledby="enterprise-info-heading">
        <SectionHeader id="enterprise-info-heading" title="企业信息" :description="detail.company.companyName" />
        <ListSurface>
          <template #tabs>
            <ContentTabs v-model="activeTab" :items="tabs" label="客户企业信息" />
          </template>

          <div v-if="activeTab === 'basic'" class="detail-tab-panel" role="tabpanel" aria-label="基本信息">
            <div class="identity-grid">
              <article class="detail-info-card">
                <h3>所属企业信息</h3>
                <dl class="detail-definition-grid">
                  <div><dt>企业名称</dt><dd>{{ detail.company.companyName }}</dd></div>
                  <div><dt>企业分级</dt><dd>{{ detail.company.enterpriseLevel }}</dd></div>
                  <div><dt>企业税号</dt><dd>{{ detail.company.taxNumber }}</dd></div>
                  <div><dt>购买力</dt><dd>{{ detail.company.purchasingPower }}</dd></div>
                  <div><dt>所属行业</dt><dd>{{ detail.company.industry }}</dd></div>
                  <div><dt>社保人数</dt><dd>{{ detail.company.insuredEmployees }}</dd></div>
                  <div><dt>所属地域</dt><dd>{{ detail.company.region }}</dd></div>
                  <div><dt>注册资本</dt><dd>{{ detail.company.registeredCapital }}</dd></div>
                  <div class="detail-span-full"><dt>企业类型</dt><dd>{{ detail.company.enterpriseType }}</dd></div>
                </dl>
              </article>

              <article class="detail-info-card">
                <h3>账号详细信息</h3>
                <dl class="detail-definition-grid">
                  <div><dt>Lenovo ID</dt><dd>{{ detail.account.lenovoId }}</dd></div>
                  <div><dt>账号</dt><dd>{{ detail.account.account }}</dd></div>
                  <div><dt>注册日期</dt><dd>{{ detail.account.registeredAt }}</dd></div>
                  <div><dt>注册来源</dt><dd>{{ detail.account.channel }}</dd></div>
                  <div><dt>所属分组</dt><dd>{{ detail.account.memberGroup }}</dd></div>
                  <div><dt>会员等级</dt><dd>{{ detail.account.memberLevel }}</dd></div>
                  <div><dt>最近升级日期</dt><dd>{{ detail.account.upgradedAt }}</dd></div>
                  <div><dt>绑定状态</dt><dd>{{ detail.account.boundStatus }}</dd></div>
                </dl>
              </article>
            </div>

            <div class="commerce-grid" aria-label="客户权益与交易摘要">
              <article class="commerce-card commerce-card--orders">
                <h3>订单信息</h3>
                <dl><div><dt>累计订单数</dt><dd>{{ detail.commerce.orders.total }}</dd></div><div><dt>累计订单金额</dt><dd>{{ formatCurrency(detail.commerce.orders.amount) }}</dd></div></dl>
                <button class="commerce-card-action" type="button">查看订单详情</button>
              </article>
              <article class="commerce-card commerce-card--points">
                <h3>积分信息</h3>
                <dl><div><dt>累计获得积分</dt><dd>{{ detail.commerce.points.earned }}</dd></div><div><dt>当前积分余额</dt><dd>{{ detail.commerce.points.balance }}</dd></div><div><dt>累计消费积分</dt><dd>{{ detail.commerce.points.spent }}</dd></div></dl>
                <button class="commerce-card-action" type="button">查看积分详情</button>
              </article>
              <article class="commerce-card commerce-card--coupons">
                <h3>优惠券信息</h3>
                <dl><div><dt>未使用优惠券</dt><dd>{{ detail.commerce.coupons.unused }}</dd></div><div><dt>已用优惠券</dt><dd>{{ detail.commerce.coupons.used }}</dd></div></dl>
                <button class="commerce-card-action" type="button">查看优惠券详情</button>
              </article>
            </div>

            <section class="record-section" aria-labelledby="outbound-record-heading">
              <h3 id="outbound-record-heading">用户外呼记录</h3>
              <DataTable :columns="recordColumns" :rows="detail.records.outboundCalls" row-key="salesItcode" caption="用户外呼记录" density="compact" />
            </section>
            <section class="record-section" aria-labelledby="lead-record-heading">
              <h3 id="lead-record-heading">线索记录</h3>
              <DataTable :columns="leadRecordColumns" :rows="detail.records.leads" row-key="leadId" caption="客户线索记录" density="compact" />
            </section>
            <section class="record-section" aria-labelledby="opportunity-record-heading">
              <h3 id="opportunity-record-heading">商机记录</h3>
              <DataTable :columns="opportunityRecordColumns" :rows="detail.records.opportunities" row-key="opportunityId" caption="客户商机记录" density="compact" />
            </section>
          </div>

          <div v-else-if="activeTab === 'behavior'" class="detail-tab-panel" role="tabpanel" aria-label="用户行为">
            <dl class="behavior-summary-grid">
              <div class="behavior-top-visits"><dt>浏览 TOP5</dt><dd><span v-for="item in detail.behaviorSummary.topVisits" :key="item">{{ item }}</span></dd></div>
              <div><dt>最近一次登录时间</dt><dd>{{ detail.behaviorSummary.lastLoginAt }}</dd></div>
              <div><dt>最后一次咨询时间</dt><dd>{{ detail.behaviorSummary.lastConsultedAt }}</dd></div>
              <div><dt>咨询队列</dt><dd>{{ detail.behaviorSummary.consultationQueue }}</dd></div>
              <div><dt>数据分配记录</dt><dd>{{ detail.behaviorSummary.allocationRecord }}</dd></div>
            </dl>
            <div class="behavior-statistics-grid" aria-label="消费与活跃统计">
              <article class="behavior-statistics-card">
                <h3>消费情况</h3>
                <dl>
                  <div><dt>最近一次购买时间</dt><dd>{{ detail.consumptionSummary.lastPurchaseAt }}</dd></div>
                  <div><dt>近一年购买频率</dt><dd>{{ detail.consumptionSummary.annualFrequency }}</dd></div>
                  <div><dt>近一年购买金额</dt><dd>{{ detail.consumptionSummary.annualAmount }}</dd></div>
                  <div><dt>客户分层</dt><dd>{{ detail.consumptionSummary.customerTier }}</dd></div>
                </dl>
              </article>
              <article class="behavior-statistics-card">
                <h3>活跃情况</h3>
                <dl>
                  <div><dt>近7天访问次数</dt><dd>{{ detail.activitySummary.visits7Days }} 次</dd></div>
                  <div><dt>近30天访问次数</dt><dd>{{ detail.activitySummary.visits30Days }} 次</dd></div>
                  <div><dt>次日访问平均时长</dt><dd>{{ detail.activitySummary.averageNextDayDuration }}</dd></div>
                </dl>
              </article>
            </div>
            <section class="record-section" aria-labelledby="behavior-detail-heading">
              <h3 id="behavior-detail-heading">行为明细</h3>
              <DataTable :columns="behaviorColumns" :rows="detail.behaviors" row-key="url" caption="客户行为明细" density="compact" />
            </section>
          </div>

          <div v-else class="detail-tab-panel" role="tabpanel" aria-label="打分日志">
            <DataTable :columns="scoreColumns" :rows="detail.scoreLogs" row-key="id" caption="客户打分日志" density="compact" />
          </div>
        </ListSurface>
      </section>
    </template>

    <ListSurface v-else>
      <FeedbackState state="empty" title="未找到用户档案" description="该 Lenovo ID 不存在或已不在当前演示数据中。">
        <template #action><button class="btn btn-primary" type="button" @click="goBack">返回用户档案</button></template>
      </FeedbackState>
    </ListSurface>
  </main>
</template>

<style scoped>
.profile-detail-page { display: grid; gap: var(--space-4, 16px); min-width: 0; overflow-x: clip; container-type: inline-size; color: var(--color-text); font-size: var(--text-sm, 13px); }
.profile-value-summary, .enterprise-section { display: grid; gap: var(--space-4, 16px); min-width: 0; }
.detail-tab-panel { display: grid; gap: var(--space-4, 16px); min-width: 0; padding: var(--space-4, 16px); }
.identity-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4, 16px); min-width: 0; }
.detail-info-card, .commerce-card, .record-section { min-width: 0; border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); background: var(--color-surface); }
.detail-info-card { padding: var(--space-4, 16px); }
.detail-info-card h3, .commerce-card h3, .record-section h3 { margin: 0; color: var(--color-text); font-size: var(--text-base, 14px); font-weight: 600; line-height: 1.5; }
.detail-definition-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3, 12px) var(--space-6, 24px); margin: var(--space-4, 16px) 0 0; }
.detail-definition-grid > div { display: grid; grid-template-columns: minmax(84px, auto) minmax(0, 1fr); gap: var(--space-2, 8px); min-width: 0; }
.detail-definition-grid .detail-span-full { grid-column: 1 / -1; }
.detail-definition-grid dt, .behavior-summary-grid dt, .commerce-card dt { color: var(--color-text-tertiary); }
.detail-definition-grid dd, .behavior-summary-grid dd, .commerce-card dd { min-width: 0; margin: 0; color: var(--color-text); overflow-wrap: anywhere; }
.commerce-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-4, 16px); min-width: 0; }
.commerce-card { display: flex; min-height: 220px; flex-direction: column; padding: var(--space-4, 16px); background: var(--color-surface-subtle); }
.commerce-card dl { display: grid; gap: var(--space-3, 12px); margin: var(--space-4, 16px) 0 0; }
.commerce-card dl > div { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-3, 12px); }
.commerce-card dd { font-size: var(--text-lg, 18px); font-weight: 600; font-variant-numeric: tabular-nums; }
.commerce-card-action { margin-top: auto; border: 0; border-top: 1px solid var(--color-border-subtle); padding: var(--space-3, 12px) 0 0; background: transparent; color: var(--color-primary); font: inherit; text-align: left; cursor: default; }
.record-section { overflow: hidden; }
.record-section h3 { padding: var(--space-3, 12px) var(--space-4, 16px); border-bottom: 1px solid var(--color-border-subtle); }
.behavior-summary-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3, 12px); margin: 0; }
.behavior-summary-grid > div { display: grid; gap: var(--space-2, 8px); min-width: 0; padding: var(--space-4, 16px); border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); background: var(--color-surface-subtle); }
.behavior-top-visits { grid-column: 1 / -1; }
.behavior-top-visits dd { display: flex; flex-wrap: wrap; gap: var(--space-2, 8px); }
.behavior-top-visits span { padding: 4px 8px; border-radius: 9999px; background: var(--color-primary-subtle); color: var(--color-primary); }
.behavior-statistics-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4, 16px); min-width: 0; }
.behavior-statistics-card { min-width: 0; padding: var(--space-4, 16px); border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); background: var(--color-surface); }
.behavior-statistics-card h3 { margin: 0 0 var(--space-3, 12px); color: var(--color-text); font-size: var(--text-base, 14px); font-weight: 600; }
.behavior-statistics-card dl { display: grid; gap: var(--space-3, 12px); margin: 0; }
.behavior-statistics-card dl > div { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-3, 12px); min-width: 0; }
.behavior-statistics-card dt { color: var(--color-text-tertiary); }
.behavior-statistics-card dd { min-width: 0; margin: 0; color: var(--color-text); text-align: right; overflow-wrap: anywhere; }
.profile-detail-page :deep(.btn) { min-height: 36px; padding: 0 var(--space-4, 16px); }
@container (max-width: 1039px) { .identity-grid, .commerce-grid, .behavior-statistics-grid { grid-template-columns: minmax(0, 1fr); }.detail-definition-grid { grid-template-columns: minmax(0, 1fr); }.detail-definition-grid .detail-span-full { grid-column: auto; } }
@container (max-width: 719px) { .behavior-summary-grid { grid-template-columns: minmax(0, 1fr); }.behavior-top-visits { grid-column: auto; }.detail-tab-panel { padding: var(--space-3, 12px); } }
</style>
