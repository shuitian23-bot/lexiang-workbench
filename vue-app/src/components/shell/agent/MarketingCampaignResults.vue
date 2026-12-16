<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import DataTable from '@/components/content/DataTable.vue'
import MetricCard from '@/components/content/MetricCard.vue'
import MetricGrid from '@/components/content/MetricGrid.vue'
import SectionCard from '@/components/content/SectionCard.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import type { MarketingExpertPocTask } from '@/services/marketingExpertPocTasks'
import { PILOT_READY_MS } from '@/services/marketingCampaignLifecycle'
import {
  defaultReview, expandedSnapshot, marketingChannels, marketingCoupons, marketingMetrics,
  marketingTargets, marketingTrend, pilotSms, pilotSteps
} from '@/services/marketingCampaignResults'
import { pocSessionStorage } from '@/services/pocStorage'

const props = defineProps<{ task: MarketingExpertPocTask }>()
const emit = defineEmits<{ advance: [action: 'expand' | 'end' | 'archive', note?: string] }>()
const piloting = computed(() => props.task.status === 'running')
const reviewing = computed(() => props.task.status === 'review')
const archived = computed(() => props.task.status === 'archived')
const finished = computed(() => reviewing.value || archived.value)
const results = ref<HTMLElement>()
const endDialog = ref<HTMLDialogElement>()
const showBoard = ref(false)
const completed = ref(0)
const pilotReady = computed(() => completed.value === pilotSteps.length)
const note = ref('')
const noteWarning = ref(false)

const skillColumns = [
  { key: 'name', label: 'Skill' }, { key: 'duty', label: '执行内容' },
  { key: 'progress', label: '进度' }, { key: 'receipt', label: '执行回执' }
]
const channelColumns = [
  { key: 'channel', label: '渠道' }, { key: 'plan', label: '广告计划' },
  { key: 'sent', label: '发送量', align: 'right' as const },
  { key: 'cost', label: '触达费用', align: 'right' as const }
]
const targetColumns = [
  { key: 'name', label: '指标' }, { key: 'target', label: '目标' }, { key: 'actual', label: '活动结果' },
  { key: 'rate', label: '达成率' }, { key: 'result', label: '结论' }
]
const couponColumns = [
  { key: 'name', label: '补贴券' }, { key: 'benefit', label: '优惠（元）' },
  { key: 'redeemed', label: '核销数量', align: 'right' as const },
  { key: 'cost', label: '补贴金额', align: 'right' as const }
]
const channelRows = computed(() => marketingChannels.map(row => ({
  ...row,
  plan: row.channel === '短信' ? props.task.campaign?.plan.smsName : props.task.campaign?.plan.pushName
})))

const skillRows = computed(() => {
  if (!piloting.value) return expandedSnapshot
  const done = pilotSteps.slice(0, completed.value).map(step => ({ ...step, progress: 100 }))
  return pilotReady.value ? [...done, { ...pilotSms, progress: 0 }] : done
})

// Base elapsed time on the original start, including time spent outside the task.
watch([piloting, () => props.task.startedAt], ([active, startedAt], _, onCleanup) => {
  completed.value = 0
  if (!active || !startedAt) return
  const start = Date.parse(startedAt)
  if (!Number.isFinite(start)) return
  let timer: ReturnType<typeof setTimeout>
  function update() {
    const elapsed = Math.max(0, Date.now() - start)
    const interval = PILOT_READY_MS / pilotSteps.length
    completed.value = Math.min(pilotSteps.length, Math.floor(elapsed / interval))
    if (!pilotReady.value) timer = setTimeout(update, interval * (completed.value + 1) - elapsed)
  }
  update()
  onCleanup(() => clearTimeout(timer))
}, { immediate: true })

// Keep unfinished review edits local to this task and approved version.
watch([() => props.task.id, () => props.task.planVersion, () => props.task.status], ([id, version, status]) => {
  endDialog.value?.close()
  showBoard.value = false
  noteWarning.value = false
  const key = 'marketing-review:' + id + ':' + version
  try {
    if (status === 'archived') pocSessionStorage.removeItem(key)
    if (status === 'review') note.value = pocSessionStorage.getItem(key) ?? defaultReview
  } catch {
    if (status === 'review') {
      note.value = defaultReview
      noteWarning.value = true
    }
  }
}, { immediate: true })

function updateNote(event: Event) {
  note.value = (event.target as HTMLTextAreaElement).value
  try {
    pocSessionStorage.setItem('marketing-review:' + props.task.id + ':' + props.task.planVersion, note.value)
    noteWarning.value = false
  } catch {
    noteWarning.value = true
  }
}

async function advance(action: 'expand' | 'end' | 'archive') {
  if (action === 'expand' && (!piloting.value || !pilotReady.value)) return
  if (action === 'end' && (props.task.status !== 'observing' || !endDialog.value?.open)) return
  if (action === 'archive' && (!reviewing.value || !note.value.trim())) return
  endDialog.value?.close()
  const previous = props.task.status
  emit('advance', action, action === 'archive' ? note.value.trim() : undefined)
  await nextTick()
  if (previous !== props.task.status) results.value?.focus({ preventScroll: true })
}
</script>

<template>
  <section ref="results" class="campaign-results" aria-label="活动执行与结果" tabindex="-1">
    <SectionCard v-if="piloting" data-testid="marketing-pilot">
      <template #header>
        <SectionHeader title="灰度投放" description="第 1 天 · 首批 738 人（1%）· 模拟执行">
          <template #actions>
            <button v-if="pilotReady" type="button" class="btn btn-primary" @click="advance('expand')">确认放量</button>
          </template>
        </SectionHeader>
      </template>
      <div role="status">
        <template v-if="pilotReady">
          <StatusTag tone="success">首批送达率和投诉率均达标</StatusTag>
          <p>确认后将分批触达剩余 73,042 人。优先使用乐享 Push，短信只发给尚未触达的人。整个活动每人最多触达一次。</p>
        </template>
        <template v-else-if="task.startedAt && Number.isFinite(Date.parse(task.startedAt))">
          <strong>正在调用 Skill · {{ pilotSteps[completed].name }}</strong>
          <p>{{ pilotSteps[completed].duty }}</p>
          <progress aria-label="灰度投放进度" :max="pilotSteps.length" :value="completed" />
        </template>
        <p v-else>启动时间缺失，暂时无法核对首批投放结果。</p>
      </div>
    </SectionCard>

    <SectionCard v-if="finished" data-testid="marketing-review">
      <template #header>
        <SectionHeader title="活动复盘" description="2026-12-21 至 2027-01-10 · 共 21 天 · 模拟数据">
          <template v-if="reviewing" #meta>
            <StatusTag tone="warning">AI 生成，待运营确认</StatusTag>
          </template>
        </SectionHeader>
      </template>
      <strong>首购转化率达到 3.0%，总成本 15.07 万元，低于预算 4.93 万元。</strong>
      <h3>目标达成情况</h3>
      <DataTable :columns="targetColumns" :rows="marketingTargets" row-key="name" caption="活动目标达成情况" density="compact">
        <template #cell-result><StatusTag tone="success">达标</StatusTag></template>
      </DataTable>
      <h3>补贴券核销</h3>
      <p>共核销 2,213 张，补贴 14.94 万元。全能本和平板贡献了 1,660 张，下一轮可优先核对这两档库存。</p>
      <DataTable :columns="couponColumns" :rows="marketingCoupons" row-key="name" caption="三档补贴券核销明细" density="compact" />
      <h3>渠道表现与改进建议</h3>
      <p>乐享 Push 发送 47,957 次，短信发送 25,823 条。短信点击表现偏弱，建议下次把优惠金额放在开头，并继续排除已触达用户。</p>
      <template v-if="reviewing">
        <h3><label for="marketing-review-note">复盘结论</label></h3>
        <textarea
          id="marketing-review-note" rows="4" :value="note" :aria-invalid="!note.trim()"
          aria-describedby="marketing-review-help" @input="updateNote"
        />
        <p id="marketing-review-help" class="muted">
          {{ note.trim() ? '可修改结论。归档后保存在原任务中，供下一次活动参考。' : '请填写复盘结论后再归档。' }}
        </p>
        <p v-if="noteWarning" role="alert">浏览器无法暂存修改，请在离开前复制复盘结论。</p>
      </template>
      <template v-else>
        <h3>已归档的复盘结论</h3>
        <p class="saved-note">{{ task.campaign?.reviewNote }}</p>
      </template>
      <template #footer>
        <div class="result-actions">
          <button type="button" class="btn btn-secondary" :aria-expanded="showBoard" @click="showBoard = !showBoard">
            {{ showBoard ? '收起数据看板' : '查看数据看板' }}
          </button>
          <button v-if="reviewing" type="button" class="btn btn-primary" :disabled="!note.trim()" @click="advance('archive')">确认归档</button>
        </div>
      </template>
    </SectionCard>

    <SectionCard v-if="task.status === 'observing' || showBoard" data-testid="marketing-dashboard">
      <template #header>
        <SectionHeader title="数据看板" description="已分批放量 · 活动第 14 天的模拟数据">
          <template v-if="!finished" #actions>
            <button type="button" class="btn btn-primary" @click="endDialog?.showModal()">结束活动并复盘</button>
          </template>
        </SectionHeader>
      </template>
      <MetricGrid data-flow-role="summary">
        <MetricCard v-for="item in marketingMetrics" :key="item.label" v-bind="item" />
      </MetricGrid>
      <div class="dashboard-analysis">
        <figure>
          <figcaption>近 14 日趋势</figcaption>
          <svg role="img" aria-label="触达、领券与核销均呈上升趋势，曲线仅示意相对变化" viewBox="36 76 528 108">
            <line v-for="y in [80, 105, 130, 155, 180]" :key="y" x1="40" x2="560" :y1="y" :y2="y" stroke="var(--color-border-subtle)" />
            <polyline
              v-for="series in marketingTrend" :key="series.key" :class="series.key" :points="series.points"
              stroke="currentColor" stroke-width="2" fill="none" vector-effect="non-scaling-stroke"
            />
          </svg>
          <div class="axis muted"><span>第 1 天</span><span>第 7 天</span><span>第 14 天</span></div>
          <div class="legend">
            <span v-for="series in marketingTrend" :key="series.key"><i :class="series.key" />{{ series.label }}</span>
          </div>
          <p class="muted">曲线仅示意相对变化，暂无逐日明细。</p>
        </figure>
        <div>
          <h3>AI 解读 <span class="muted">{{ finished ? '活动期间的建议' : '供运营参考' }}</span></h3>
          <p>投诉率和退订率都低于上限，建议保持当前频次。短信点击表现偏弱，下次可在开头写明优惠金额。</p>
          <p>全能本和平板券核销较多，建议核对剩余库存。已触达用户本轮不再推送。</p>
        </div>
      </div>
      <h3>分渠道明细</h3>
      <DataTable :columns="channelColumns" :rows="channelRows" row-key="channel" caption="各渠道的计划、发送量与触达费用" density="compact" />
      <p class="muted">共发送 73,780 条，按消息编号核对回执。各渠道的送达、点击、领券、核销与 ROI 暂无明细。</p>
    </SectionCard>

    <details v-if="skillRows.length" :key="task.status" class="execution-record">
      <summary>{{ piloting ? '首批投放记录' : '投放记录 · 第 3 天执行快照' }} · {{ skillRows.length }} 个 Skill</summary>
      <p v-if="!piloting" class="muted">当日整体进度 38%。下表保留放量初期的模拟回执。</p>
      <DataTable :columns="skillColumns" :rows="skillRows" row-key="name" caption="Skill 执行记录与回执" density="compact">
        <template #cell-progress="{ row }">
          <StatusTag :tone="row.progress === 100 ? 'success' : row.progress ? 'primary' : 'neutral'">
            {{ row.progress === 100 ? '已完成' : row.progress ? row.progress + '%' : '待放量' }}
          </StatusTag>
        </template>
      </DataTable>
      <p v-if="pilotReady || !piloting" class="saved-note"><strong>已审触达文案</strong><br />{{ task.campaign?.plan.copy }}</p>
    </details>

    <dialog ref="endDialog" aria-labelledby="marketing-end-title">
      <h2 id="marketing-end-title">确认结束活动？</h2>
      <p>{{ task.title }} · {{ task.planVersion }}<br />{{ task.campaign?.number }}</p>
      <p>演示将推进到活动期满，停止后续投放，并根据最终回执生成复盘报告。</p>
      <div class="result-actions">
        <button type="button" class="btn btn-secondary" autofocus @click="endDialog?.close()">继续观察</button>
        <button type="button" class="btn btn-primary" @click="advance('end')">确认结束</button>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.campaign-results {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4, 16px);
  min-width: 0;
  scroll-margin-block-start: var(--space-4, 16px);
  overflow-wrap: anywhere;
  color: var(--color-text);
  font-size: var(--text-base, 14px);
  line-height: 1.65;
}
.campaign-results:focus { outline: none; }
h3, figcaption { margin: var(--space-4, 16px) 0 var(--space-2, 8px); font-size: var(--text-base, 14px); font-weight: 600; }
p { margin: var(--space-2, 8px) 0 0; }
.muted { color: var(--color-text-secondary); font-size: var(--text-xs, 12px); font-weight: 400; }
progress { width: 100%; height: 8px; accent-color: var(--color-primary); }
.dashboard-analysis {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: var(--space-5, 20px);
}
figure { min-width: 0; margin: 0; }
figure svg { width: 100%; display: block; margin-top: var(--space-4, 16px); }
.axis, .legend, .result-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2, 8px); }
.axis { justify-content: space-between; }
.legend { margin-top: var(--space-3, 12px); gap: var(--space-4, 16px); font-size: var(--text-xs, 12px); }
.legend i { display: inline-block; width: 16px; vertical-align: middle; margin-right: var(--space-1, 4px); border-top: 3px solid currentColor; }
.reach { color: var(--chart-blue, var(--color-primary)); }
.claim { color: var(--chart-green, var(--color-success)); }
.redeem { color: var(--chart-purple, var(--purple)); }
@media (prefers-reduced-motion: no-preference) {
  figure svg { animation: reveal-chart 0.6s ease-out; }
}
@keyframes reveal-chart { from { opacity: 0; } to { opacity: 1; } }
.execution-record { min-width: 0; background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-3, 12px) var(--space-4, 16px); }
summary { cursor: pointer; font-size: var(--text-sm, 13px); }
.execution-record[open] summary, .execution-record .muted { margin-bottom: var(--space-3, 12px); }
.saved-note { white-space: pre-line; }
textarea {
  display: block;
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
  min-height: 96px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  padding: var(--space-3, 12px);
  font: inherit;
  color: inherit;
}
textarea:focus-visible, summary:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.result-actions { justify-content: flex-end; }
dialog {
  width: min(440px, calc(100% - 32px));
  box-sizing: border-box;
  background: var(--color-surface);
  color: var(--color-text);
  padding: var(--space-5, 20px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}
dialog h2 { margin: 0; font-size: var(--text-lg, 18px); }
dialog .result-actions { margin-top: var(--space-4, 16px); }
dialog::backdrop { background: var(--color-text); opacity: 0.32; }
@container (max-width: 719px) {
  .dashboard-analysis { grid-template-columns: minmax(0, 1fr); gap: 0; }
}
</style>
