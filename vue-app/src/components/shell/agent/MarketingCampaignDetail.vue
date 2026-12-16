<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import SectionCard from '@/components/content/SectionCard.vue'
import MarketingCampaignPlan from './MarketingCampaignPlan.vue'
import MarketingCampaignResults from './MarketingCampaignResults.vue'
import type { CampaignAction, CampaignRecord } from '@/services/marketingCampaignLifecycle'
import type { CampaignPlan } from '@/services/marketingCampaignPlan'
import type { MarketingExpertPocTask } from '@/services/marketingExpertPocTasks'

const props = defineProps<{ task: MarketingExpertPocTask; campaign: CampaignRecord }>()
const emit = defineEmits<{
  change: [id: string, action: CampaignAction, version: string, payload?: CampaignPlan | string]
  launch: []
  exit: []
}>()
const editing = ref(false)
const dirty = ref(false)
const active = computed(() => ['running', 'observing', 'review', 'archived'].includes(props.task.status))
const canEdit = computed(() => ['draft', 'rejected'].includes(props.task.status))
const feedback = ref('')
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
})
function change(action: CampaignAction, payload?: CampaignPlan | string) {
  emit('change', props.task.id, action, props.task.planVersion, payload)
}
watch(() => props.task.status, () => {
  feedback.value = ''
  editing.value = false
})
watch(() => props.task.planVersion, (version, prior) => {
  editing.value = false
  feedback.value = '方案已更新至 ' + version + '，请重新核对。'
  if (prior) void nextTick(() => summary.value?.scrollIntoView({ block: 'nearest' }))
})
const summary = ref<HTMLElement>()
</script>

<template>
  <MarketingCampaignResults v-if="active" :task="task" @advance="change" />
  <div v-if="!active && !editing" ref="summary" class="summary">
    <SectionCard size="compact">
      <template #header>
        <SectionHeader
          :title="(task.status === 'approved' ? '已审方案 · ' : '营销方案 · ') + task.planVersion"
          description="2026-12-21 至 2027-01-10，共 21 天"
        />
      </template>
      <dl class="overview">
        <div><dt>可触达人群</dt><dd>{{ task.plan.audience }}</dd><small>73,780 人，首批试投 738 人</small></div>
        <div><dt>渠道与权益</dt><dd>{{ task.plan.channel }}</dd><small>{{ task.plan.benefit }}</small></div>
        <div><dt>预估成本 / 预算</dt><dd>15.07 万元 / {{ task.plan.budget }}</dd><small>预算使用率 75.4%</small></div>
        <div><dt>预估 ROI</dt><dd>1 : 48.2</dd><small>首购转化目标 3.0%</small></div>
      </dl>
      <details class="request">
        <summary>原始需求</summary>
        <p>{{ task.request }}</p>
      </details>
    </SectionCard>
    <div class="next-action" :class="{ rejected: task.status === 'rejected' }" aria-live="polite">
      <template v-if="task.status === 'draft'">
        <p v-if="dirty">还有未保存的修改。请先在「修改方案」里保存或取消。</p>
        <p v-else>{{ feedback || '请核对下方方案明细。提交后，由项目负责人初审、营销负责人终审。' }}</p>
        <button type="button" class="btn btn-primary" :disabled="dirty" @click="change('submit')">提交审批</button>
      </template>
      <template v-else-if="task.status === 'pending' || task.status === 'final'">
        <p>{{ task.status === 'pending' ? '等待项目负责人张敏初审。' : '初审已通过，等待营销负责人李强终审。' }}可先离开，在助手里模拟审批结果。</p>
        <button type="button" class="btn btn-secondary" @click="emit('exit')">先离开</button>
      </template>
      <template v-else-if="task.status === 'approved'">
        <p>两级审批已通过。核对 {{ task.planVersion }} 后，先向 738 人试投。</p>
        <button type="button" class="btn btn-primary" @click="emit('launch')">确认启动投放</button>
      </template>
      <p v-else-if="task.status === 'rejected'"><strong>驳回原因</strong>　{{ campaign.rejection }}　请修改后重新提交审批。</p>
    </div>
  </div>

  <MarketingCampaignPlan
    :key="task.planVersion" v-model:editing="editing" v-model:dirty="dirty" :draft-key="task.id + '-' + task.planVersion"
    :plan="campaign.plan" :editable="canEdit" @save="change('edit', $event)"
  />

  <SectionCard v-if="campaign.events.length && !editing" size="compact">
    <template #header>
      <SectionHeader :title="active ? '审批与执行记录' : '审批记录'" description="按操作时间倒序排列 · 本地模拟" />
    </template>
    <div class="records">
      <div v-for="(entry, index) in [...campaign.events].reverse()" :key="index" class="record">
        <small>{{ dateFormat.format(new Date(entry.time)) }} · {{ entry.version }}</small>
        <div>
          {{ entry.label }}
          <details v-if="entry.snapshot" class="snapshot">
            <summary>查看送审内容</summary>
            <p>{{ entry.snapshot.title }}</p>
            <p>{{ entry.snapshot.copy }}</p>
            <p>{{ entry.snapshot.pushName }} · {{ entry.snapshot.smsName }}</p>
            <p>{{ entry.snapshot.landingPage }}</p>
          </details>
        </div>
      </div>
    </div>
  </SectionCard>
</template>

<style scoped>
.summary, .overview, .records, .record { display: grid; min-width: 0; gap: var(--space-3, 12px); }
.overview {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;
}
.overview dt, small, .request, .snapshot { font-size: var(--text-sm, 13px); color: var(--color-text-secondary); }
.overview dd { margin: var(--space-1, 4px) 0; font-size: var(--text-md, 14px); font-weight: 600; }
.request { margin-top: var(--space-3, 12px); }
.request p, .snapshot p { white-space: pre-wrap; margin: var(--space-2, 8px) 0 0; }
summary { width: fit-content; cursor: pointer; color: var(--color-primary); }
.next-action {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2, 8px);
  padding: var(--space-3, 12px) var(--space-4, 16px);
  border-radius: var(--radius-md);
  background: var(--color-primary-subtle);
}
.next-action p { margin: 0; font-size: var(--text-sm, 13px); }
.next-action.rejected { background: var(--color-danger-subtle); color: var(--color-danger); }
.record { grid-template-columns: 140px minmax(0, 1fr); }
.snapshot { margin-top: var(--space-1, 4px); }
@container (max-width: 800px) {
  .overview { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 479px) {
  .record { grid-template-columns: minmax(0, 1fr); gap: var(--space-1, 4px); }
}
</style>
