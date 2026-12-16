<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import ContentTabs from '@/components/content/ContentTabs.vue'
import FilterChoiceGroup from '@/components/content/FilterChoiceGroup.vue'
import FilterSelect from '@/components/content/FilterSelect.vue'

const emit = defineEmits<{ cite: [text: string] }>()
const group = useId()
const views = [
  { key: 'target', label: '寒促圈选' },
  { key: 'overview', label: '全体学生' },
  { key: 'channel', label: '认证渠道' }
]
const view = ref('target')
const period = ref('fy')
const metric = ref('新增认证')
const picked = ref('')

// V5 学生经营看板按日聚合的四个区间，截止日固定。只保留汇总值。
// 顺序为官网、门店、乐享、服务。核销额沿用看板按权益使用率推算的演示值。
type Counts = [certified: number, purchases: number, repeats: number, gmv: number, repeatGmv: number]
const snapshots: Record<string, { label: string; start: string; redeemed: number; channels: Counts[] }> = {
  fy: {
    label: '本财年', start: '2026-04-01', redeemed: 1022899281,
    channels: [
      [226738, 227953, 145523, 1690338302, 772546299], [164072, 200054, 110897, 1679533248, 732283043],
      [81607, 84458, 50002, 878822458, 400662786], [62852, 14050, 9335, 10685853, 6509807]
    ]
  },
  month: {
    label: '近 30 天', start: '2026-09-21', redeemed: 63723824,
    channels: [
      [11965, 10804, 7897, 63649244, 33193296], [4279, 7266, 4309, 57087410, 25122997],
      [9703, 11980, 8866, 117975080, 68798906], [9938, 2084, 1425, 1904382, 1019687]
    ]
  },
  week: {
    label: '近 7 天', start: '2026-10-14', redeemed: 4022341,
    channels: [
      [2321, 3119, 2424, 7535756, 5057841], [179, 1094, 919, 3387566, 1946585],
      [769, 1873, 1473, 3658301, 1647019], [2422, 531, 372, 477144, 204255]
    ]
  },
  day: {
    label: '最近一天', start: '2026-10-20', redeemed: 652119,
    channels: [
      [348, 381, 290, 831684, 557208], [25, 113, 98, 461068, 302991],
      [145, 233, 175, 1068073, 497508], [363, 78, 59, 69718, 43926]
    ]
  }
}
const end = '2026-10-20'
const snapshot = computed(() => snapshots[period.value])
const range = computed(() => snapshot.value.start === end ? end : snapshot.value.start + ' 至 ' + end)
const count = (value: number) => value.toLocaleString('zh-CN')
const yuan = (value: number) => count(value) + ' 元'
const channelMetrics: Record<string, (row: Counts) => string> = {
  新增认证: row => count(row[0]) + ' 人',
  购买人次: row => count(row[1]) + ' 人次',
  '购买 GMV': row => yuan(row[3]),
  复购人次: row => count(row[2]) + ' 人次',
  '复购 GMV': row => yuan(row[4]),
  次均购买金额: row => row[1] ? yuan(Math.round(row[3] / row[1])) : '—',
  复购人次占比: row => row[1] ? (100 * row[2] / row[1]).toFixed(1) + '%' : '—'
}
const labels = ['官网', '门店', '乐享', '服务', '合计']
const metrics = computed(() => {
  const { channels, redeemed } = snapshot.value
  const total = channels.reduce<Counts>((sum, row) =>
    [sum[0] + row[0], sum[1] + row[1], sum[2] + row[2], sum[3] + row[3], sum[4] + row[4]], [0, 0, 0, 0, 0])
  if (view.value === 'channel') {
    return [...channels, total].map((row, index) => ({ label: labels[index], value: channelMetrics[metric.value](row) }))
  }
  return [
    { label: '期末学生规模', value: '1,050,177 人' },
    { label: '购买 GMV', value: yuan(total[3]) },
    { label: '复购 GMV', value: yuan(total[4]) },
    { label: '核销 GMV（估算）', value: yuan(redeemed) }
  ]
})
watch([view, period, metric], () => { picked.value = '' })
const reference = computed(() => {
  if (view.value === 'target') return '寒促圈选 · 可触达 73,780 人'
  const item = metrics.value.find(row => row.label === picked.value)
  if (!item) return ''
  const scope = view.value === 'channel' ? '认证渠道 · ' + item.label + ' · ' + metric.value : '全体学生 · ' + item.label
  return '客群看板 · ' + scope + ' ' + item.value + ' · ' + range.value
})
function cite() {
  if (reference.value) emit('cite', '【' + reference.value + '】\n请面向本财年已认证且未购买的学生，生成寒促首购唤醒方案。')
}
</script>

<template>
  <details class="audience-insight">
    <summary>查看客群数据</summary>
    <ContentTabs v-model="view" :items="views" label="学生客群数据" />
    <div v-if="view === 'target'" class="insight-panel" role="tabpanel" aria-label="寒促圈选">
      <p>本财年通过学生认证，目前身份有效，且认证期内在全平台都没有购买记录。</p>
      <dl>
        <div><dt>符合条件</dt><dd>76,918 人</dd></div>
        <div><dt>风控剔除</dt><dd>3,138 人</dd></div>
        <div><dt>可触达</dt><dd><strong>73,780 人</strong></dd></div>
      </dl>
      <p>已排除退订、黑名单、投诉记录和近 7 天频繁收到消息的用户。</p>
    </div>
    <div v-else class="insight-panel" role="tabpanel" :aria-label="view === 'channel' ? '认证渠道' : '全体学生'">
      <div class="selectors">
        <FilterSelect v-model="period" label="统计区间" class="form-input">
          <option v-for="(item, key) in snapshots" :key="key" :value="key">{{ item.label }}</option>
        </FilterSelect>
        <FilterSelect v-if="view === 'channel'" v-model="metric" label="对比指标" class="form-input">
          <option v-for="(_, key) in channelMetrics" :key="key" :value="key">{{ key }}</option>
        </FilterSelect>
        <span>{{ range }} · 演示数据</span>
      </div>
      <FilterChoiceGroup single :label="view === 'channel' ? '选择渠道' : '选择指标'">
        <label v-for="item in metrics" :key="item.label">
          <input v-model="picked" type="radio" :name="group" :value="item.label" />
          {{ item.label }} <b>{{ item.value }}</b>
        </label>
      </FilterChoiceGroup>
      <p v-if="view === 'channel'">按学生认证渠道对比。购买和复购按日累计，同一人可多次计入。</p>
      <p v-else>学生规模统计截至 {{ end }} 身份有效的学生会员。核销金额根据权益使用率估算。</p>
    </div>
    <div class="cite-row">
      <span>{{ view === 'target' ? '引用后可以在输入框中补充活动要求。' : '引用指标供方案参考，寒促仍面向 73,780 名可触达学生。' }}</span>
      <button type="button" class="btn btn-secondary" :disabled="!reference" @click="cite">引用到输入框</button>
    </div>
  </details>
</template>

<style scoped>
.audience-insight {
  min-width: 0;
  margin-block: var(--space-2, 8px);
  font-size: var(--text-sm, 13px);
}
.audience-insight summary {
  width: fit-content;
  color: var(--color-primary);
  cursor: pointer;
}
.insight-panel {
  display: grid;
  gap: var(--space-3, 12px);
  border-block: 1px solid var(--color-border-subtle);
  padding-block: var(--space-3, 12px);
  grid-template-columns: minmax(0, 1fr);
}
.insight-panel p, dl, dd { margin: 0; }
.insight-panel p, .cite-row span, .selectors span, dt { color: var(--color-text-secondary); }
dl, .selectors, .cite-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2, 8px) var(--space-4, 16px);
}
dl > div { flex: 1 1 108px; }
dd { font-size: var(--text-lg, 18px); font-variant-numeric: tabular-nums; }
dd strong { color: var(--color-primary); }
.selectors > .filter-select-control { flex: 0 1 196px; }
.insight-panel label { flex-wrap: wrap; }
.cite-row { margin-top: var(--space-3, 12px); justify-content: space-between; }
.cite-row span { flex: 1 1 208px; }
</style>
