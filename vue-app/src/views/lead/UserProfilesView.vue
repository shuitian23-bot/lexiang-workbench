<script setup lang="ts">
import { pocLocalStorage } from '@/services/pocStorage'
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import FilterField from '@/components/content/FilterField.vue'
import DateRangePicker from '@/components/content/DateRangePicker.vue'
import RuleLogicToggle from '@/components/content/RuleLogicToggle.vue'
import MetricGrid from '@/components/content/MetricGrid.vue'
import MetricCard from '@/components/content/MetricCard.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import DataTable from '@/components/content/DataTable.vue'
import Pagination from '@/components/content/Pagination.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import UserProfileAttributeRules from '@/components/lead/UserProfileAttributeRules.vue'
import UserProfileBehaviorRules from '@/components/lead/UserProfileBehaviorRules.vue'
import PointsSelect from '@/views/points/PointsSelect.vue'
import { useAppStore } from '@/stores/app'
import { useDialogFocusManager } from '@/composables/useDialogFocusManager'
import { showWorkbenchToast } from '@/services/toast'
import { downloadTextFile } from '@/utils/download'
import { applyManualScore } from '@/services/userProfileDetails'
import {
  USER_PROFILES,
  createDefaultAttributeRule,
  createDefaultBehaviorRule,
  createDefaultProfileFilters,
  loadCustomOverviews,
  queryUserProfiles,
  saveCustomOverviews,
  serializeUserProfilesCsv,
  summarizeUserProfiles,
  type CustomOverview,
  type ProfileFilters
} from '@/services/userProfiles'

const PAGE_ID = 'lead.userProfiles'
const PAGE_SIZE = 5
const appStore = useAppStore()
const router = useRouter()
const rootRef = ref<HTMLElement | null>(null)

const baseSelectFilters = ([
  { key: 'channel', label: '注册通路', values: ['全部', '官网注册', '销售邀请', '活动注册'] },
  { key: 'memberGroup', label: '会员组', values: ['全部', '企业采购组', '渠道会员组', '个人会员组'] },
  { key: 'memberLevel', label: '会员等级', values: ['全部', '黄金会员', '白银会员', '钻石会员'] },
  { key: 'boundStatus', label: '绑定状态', values: ['全部', '已绑定', '未绑定'] }
] as const).map(({ key, label, values }) => ({
  key,
  label,
  options: values.map(value => ({ value, label: value }))
}))

function createInitialFilters(presetRegistrationDate?: string): ProfileFilters {
  const attributeRule = createDefaultAttributeRule()
  if (presetRegistrationDate) attributeRule.value = presetRegistrationDate
  return {
    ...createDefaultProfileFilters(),
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    attributeRules: [attributeRule],
    behaviorRules: [createDefaultBehaviorRule()]
  }
}

function createResetFilters(): ProfileFilters {
  return {
    ...createDefaultProfileFilters(),
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    attributeRules: [],
    behaviorRules: []
  }
}

function cloneFilters(filters: ProfileFilters): ProfileFilters {
  return {
    ...filters,
    attributeRules: filters.attributeRules.map(rule => ({ ...rule })),
    behaviorRules: filters.behaviorRules.map(rule => ({ ...rule }))
  }
}

const queryButton = ref<HTMLButtonElement | null>(null)
const draftFilters = reactive<ProfileFilters>(createInitialFilters('2026-01-05'))
const appliedFilters = ref<ProfileFilters>(createResetFilters())
const currentPage = ref(1)
const selectedIds = reactive(new Set<string>())
const customOverviews = ref<CustomOverview[]>([])
const customDialogOpen = ref(false)
const overviewName = ref('')
const overviewNameError = ref('')
const overviewNameInput = ref<HTMLInputElement | null>(null)
const overviewRulesError = ref('')
const overviewRulesFeedback = ref<HTMLElement | null>(null)
const overviewFilters = reactive<ProfileFilters>(createInitialFilters())
const manualScoreOpen = ref(false)
const manualScoreTargetId = ref('')
const manualScoreError = ref('')
const manualScoreValueInput = ref<HTMLInputElement | null>(null)
const manualScoreForm = reactive<{ direction: 'add' | 'subtract'; value: number | null; remark: string }>({
  direction: 'add',
  value: null,
  remark: ''
})
const scoreRevision = ref(0)

const result = computed(() => {
  scoreRevision.value
  return queryUserProfiles({ filters: appliedFilters.value, page: currentPage.value, pageSize: PAGE_SIZE })
})
const allFilteredRows = computed(() => {
  scoreRevision.value
  return queryUserProfiles({ filters: appliedFilters.value, pageSize: USER_PROFILES.length }).items
})
const summary = computed(() => summarizeUserProfiles(allFilteredRows.value))
const manualScoreTarget = computed(() => USER_PROFILES.find(profile => profile.lenovoId === manualScoreTargetId.value) || null)

const columns = [
  { key: 'select', label: '选择', width: '64px' },
  { key: 'lenovoId', label: 'Lenovo ID', width: '120px' },
  { key: 'account', label: '账号', width: '150px' },
  { key: 'memberLevel', label: '会员等级', width: '112px' },
  { key: 'company', label: '所属企业', width: '210px' },
  { key: 'registeredAt', label: '客户注册时间', width: '132px' },
  { key: 'upgradedAt', label: '升级企业时间', width: '132px' },
  { key: 'lastVisitedAt', label: '最后一次访问时间', width: '168px' },
  { key: 'outbound', label: '是否外呼', width: '96px' },
  { key: 'boundStatus', label: '是否绑定', width: '96px' },
  { key: 'salesOwner', label: '绑定销售人员', width: '116px' },
  { key: 'industry', label: '所属行业', width: '112px' },
  { key: 'region', label: '所属地域', width: '100px' },
  { key: 'purchaseAmount', label: '累计购买金额', width: '132px', align: 'right' as const, format: (value: unknown) => `¥${Number(value).toLocaleString('zh-CN')}` },
  { key: 'contactAccurate', label: '联系人是否准确', width: '128px' },
  { key: 'keyContact', label: '是否为关键人', width: '116px' },
  { key: 'sustainable', label: '是否可持续经营', width: '132px' },
  { key: 'score', label: '打分', width: '80px', align: 'right' as const }
]

function applyFilters() {
  appliedFilters.value = cloneFilters(draftFilters)
  currentPage.value = 1
  selectedIds.clear()
}

function resetFilters() {
  Object.assign(draftFilters, createResetFilters())
  applyFilters()
  nextTick(() => queryButton.value?.focus({ preventScroll: true }))
}

function toggleSelected(id: string) {
  if (selectedIds.has(id)) selectedIds.delete(id)
  else selectedIds.add(id)
}

function openProfileDetail(lenovoId: string) {
  router.push({ path: '/lead/user-profile-detail', query: { lenovoId } })
}

function runBatchAction(action: string) {
  if (!selectedIds.size) return
  showWorkbenchToast(`已在本地演示中对 ${selectedIds.size} 条用户执行“${action}”。`)
}

function openManualScore() {
  if (selectedIds.size !== 1) {
    showWorkbenchToast('请选择一位用户进行手动打分。')
    return
  }
  manualScoreTargetId.value = Array.from(selectedIds)[0] || ''
  manualScoreForm.direction = 'add'
  manualScoreForm.value = null
  manualScoreForm.remark = ''
  manualScoreError.value = ''
  manualScoreOpen.value = true
  nextTick(() => manualScoreValueInput.value?.focus())
}

function closeManualScore() {
  manualScoreOpen.value = false
  manualScoreError.value = ''
}

function saveManualScore() {
  const result = applyManualScore({
    lenovoId: manualScoreTargetId.value,
    direction: manualScoreForm.direction,
    value: Number(manualScoreForm.value),
    remark: manualScoreForm.remark
  })
  if (!result.ok) {
    manualScoreError.value = result.message
    return
  }
  scoreRevision.value += 1
  closeManualScore()
  showWorkbenchToast(`已完成 ${manualScoreTargetId.value} 的手动打分，当前用户分为 ${result.score} 分。`)
}

function exportRows(clearText = false) {
  const rows = selectedIds.size ? allFilteredRows.value.filter(row => selectedIds.has(row.lenovoId)) : allFilteredRows.value
  if (!rows.length) {
    showWorkbenchToast('当前没有可导出的用户档案。')
    return
  }
  downloadTextFile({
    content: `\uFEFF${serializeUserProfilesCsv(rows)}`,
    fileName: `${clearText ? '用户档案明文导出' : '用户档案'}-${new Date().toISOString().slice(0, 10)}.csv`,
    mimeType: 'text/csv;charset=utf-8'
  })
  showWorkbenchToast(`已导出 ${rows.length} 条用户档案。`)
}

function openCustomOverview() {
  overviewName.value = ''
  overviewNameError.value = ''
  overviewRulesError.value = ''
  Object.assign(overviewFilters, createInitialFilters())
  customDialogOpen.value = true
  nextTick(() => overviewNameInput.value?.focus())
}

function closeCustomOverview() {
  customDialogOpen.value = false
  overviewNameError.value = ''
  overviewRulesError.value = ''
}

function saveCustomOverview() {
  const name = overviewName.value.trim()
  overviewRulesError.value = ''
  if (!name) {
    overviewNameError.value = '请输入概览名称。'
    nextTick(() => overviewNameInput.value?.focus())
    return
  }
  const error = queryUserProfiles({ filters: overviewFilters, pageSize: 1 }).error
  if (error) {
    overviewRulesError.value = error
    nextTick(() => overviewRulesFeedback.value?.focus())
    return
  }
  const nextOverviews = [...customOverviews.value, {
    id: `overview-${Date.now()}`,
    name,
    filters: cloneFilters(overviewFilters),
    createdAt: new Date().toISOString()
  }]
  try {
    saveCustomOverviews(pocLocalStorage, nextOverviews)
  } catch {
    overviewRulesError.value = '概览未能保存，请重试。'
    nextTick(() => overviewRulesFeedback.value?.focus())
    return
  }
  customOverviews.value = nextOverviews
  closeCustomOverview()
  showWorkbenchToast(`已添加自定义概览“${name}”。`)
}

function removeCustomOverview(id: string) {
  customOverviews.value = customOverviews.value.filter(item => item.id !== id)
  saveCustomOverviews(pocLocalStorage, customOverviews.value)
}

function overviewCount(item: CustomOverview) {
  return queryUserProfiles({ filters: item.filters, pageSize: USER_PROFILES.length }).total
}

useDialogFocusManager(rootRef, '.profile-modal-layer', '.profile-modal')

onMounted(() => {
  appStore.ensureStaticTab(PAGE_ID)
  document.title = '用户档案 - 联想门户工作台'
  customOverviews.value = loadCustomOverviews(pocLocalStorage)
})
</script>

<template>
  <main ref="rootRef" class="user-profile-page">
    <ContentPageHeader title="用户档案" description="使用演示数据按会员属性和访问行为筛选客户，并保存常用的用户概览。" />

    <section class="profile-filter-surface" aria-labelledby="profile-filter-title">
      <SectionHeader id="profile-filter-title" title="数据筛选" description="点击查询后应用基础条件与规则，更新概览和列表。" />
      <form data-filter-layout class="profile-filter-form" novalidate @submit.prevent="applyFilters">
        <div class="profile-base-filters" data-filter-grid>
          <FilterField data-filter-condition data-filter-span="2" layout="placeholder" label="注册日期" group>
            <DateRangePicker v-model:start="draftFilters.startDate" v-model:end="draftFilters.endDate" label="注册日期" />
          </FilterField>
          <PointsSelect
            v-for="filter in baseSelectFilters"
            :key="filter.key"
            v-model="draftFilters[filter.key]"
            :label="filter.label"
            :options="filter.options"
            data-filter-condition
            inline-label
          />
        </div>

        <div class="profile-rule-layout">
          <UserProfileAttributeRules v-model="draftFilters.attributeRules" aria-label="用户属性筛选规则" />

          <UserProfileBehaviorRules v-model="draftFilters.behaviorRules" aria-label="用户行为筛选规则">
            <template #relations>
              <RuleLogicToggle v-if="draftFilters.attributeRules.length && draftFilters.behaviorRules.length" v-model="draftFilters.groupLogic" label="与属性组" aria-label="属性与行为规则关系" />
            </template>
          </UserProfileBehaviorRules>
        </div>

        <p v-if="result.error" class="profile-filter-error" role="alert">{{ result.error }}</p>
        <div class="profile-filter-actions" data-filter-actions><button class="btn btn-secondary" type="button" @click="resetFilters">重置</button><button ref="queryButton" class="btn btn-primary" type="submit">查询</button></div>
      </form>
    </section>

    <section class="profile-summary" aria-labelledby="profile-summary-title">
      <SectionHeader id="profile-summary-title" title="数据概览" description="指标随已应用的筛选条件更新。">
        <template #actions><button class="btn btn-secondary" type="button" @click="openCustomOverview">+ 自定义概览</button></template>
      </SectionHeader>
      <MetricGrid :columns="4" data-flow-role="summary">
        <MetricCard label="会员总数" :value="summary.total" />
        <MetricCard label="企业会员数" :value="summary.enterpriseMembers" />
        <MetricCard label="已绑定会员数" :value="summary.boundMembers" />
        <MetricCard label="关键联系人" :value="summary.keyContacts" />
        <MetricCard v-for="item in customOverviews" :key="item.id" :label="item.name" :value="overviewCount(item)">
          <template #header><span class="custom-overview-heading"><span>{{ item.name }}</span><button type="button" :aria-label="`删除自定义概览 ${item.name}`" @click="removeCustomOverview(item.id)">删除</button></span></template>
        </MetricCard>
      </MetricGrid>
    </section>

    <section class="profile-list-section" aria-labelledby="profile-list-title">
      <SectionHeader id="profile-list-title" title="数据列表" description="可选择用户执行本地批量操作或导出当前筛选结果。" />
      <ListSurface :state="result.error ? 'error' : result.total ? 'data' : 'empty'">
        <template #toolbar>
          <div class="profile-table-toolbar">
            <span>共 {{ result.total }} 条</span><strong v-if="selectedIds.size">已选择 {{ selectedIds.size }} 条</strong>
            <div class="profile-batch-actions">
              <button type="button" :disabled="!selectedIds.size" @click="runBatchAction('指定业务')">指定业务</button>
              <button type="button" :disabled="!selectedIds.size" @click="runBatchAction('绑定销售')">绑定销售</button>
              <button type="button" :disabled="!selectedIds.size" @click="runBatchAction('解绑销售')">解绑销售</button>
              <button type="button" :disabled="!selectedIds.size" @click="runBatchAction('触达')">触达</button>
              <button type="button" :disabled="selectedIds.size !== 1" @click="openManualScore">打分</button>
              <button type="button" @click="exportRows(false)">导出</button>
              <button type="button" @click="exportRows(true)">明文导出</button>
              <button type="button" :disabled="!selectedIds.size" @click="runBatchAction('批量更新')">批量更新</button>
            </div>
          </div>
        </template>
        <FeedbackState v-if="result.error" state="error" title="筛选条件有误" :description="result.error" />
        <FeedbackState v-else-if="!result.total" state="filtered-empty" title="没有符合条件的用户" description="请调整筛选规则后重新查询。" />
        <DataTable v-else :columns="columns" :rows="result.items" row-key="lenovoId" caption="用户档案列表" density="compact">
          <template #cell-select="{ row }"><input type="checkbox" :checked="selectedIds.has(String(row.lenovoId))" :aria-label="`选择 ${row.lenovoId}`" @change="toggleSelected(String(row.lenovoId))" /></template>
          <template #cell-lenovoId="{ row }"><button class="profile-id" type="button" @click="openProfileDetail(String(row.lenovoId))">{{ row.lenovoId }}</button></template>
        </DataTable>
        <template #pagination><Pagination v-model:page="currentPage" :page-size="PAGE_SIZE" :total="result.total" /></template>
      </ListSurface>
    </section>

    <div v-if="customDialogOpen" class="profile-modal-layer" @click.self="closeCustomOverview">
      <section class="profile-modal overview-modal" role="dialog" aria-modal="true" aria-labelledby="custom-overview-title">
        <header class="profile-modal-header"><h2 id="custom-overview-title">自定义概览</h2><button data-dialog-close type="button" aria-label="关闭自定义概览" @click="closeCustomOverview">×</button></header>
        <form class="profile-overview-form" novalidate @submit.prevent="saveCustomOverview">
          <div class="profile-modal-body">
            <label class="overview-name-field"><span>概览名称 <b aria-hidden="true">*</b></span><input ref="overviewNameInput" v-model="overviewName" type="text" aria-required="true" :aria-invalid="Boolean(overviewNameError)" :aria-describedby="overviewNameError ? 'overview-name-error' : undefined" placeholder="请输入概览名称" @input="overviewNameError = ''" /></label>
            <p v-if="overviewNameError" id="overview-name-error" class="field-error" role="alert">{{ overviewNameError }}</p>

            <UserProfileAttributeRules v-model="overviewFilters.attributeRules" aria-label="自定义概览用户属性" />

            <UserProfileBehaviorRules v-model="overviewFilters.behaviorRules" aria-label="自定义概览用户行为">
              <template #relations>
                <RuleLogicToggle v-if="overviewFilters.attributeRules.length && overviewFilters.behaviorRules.length" v-model="overviewFilters.groupLogic" label="与属性组" aria-label="自定义概览属性与行为关系" />
              </template>
            </UserProfileBehaviorRules>
            <p v-if="overviewRulesError" ref="overviewRulesFeedback" class="field-error" role="alert" tabindex="-1">{{ overviewRulesError }}</p>
          </div>
          <footer class="profile-modal-footer"><button class="btn btn-secondary" type="button" @click="closeCustomOverview">取消</button><button class="btn btn-primary" type="submit">保存概览</button></footer>
        </form>
      </section>
    </div>

    <div v-if="manualScoreOpen" class="profile-modal-layer" @click.self="closeManualScore">
      <section class="profile-modal manual-score-modal" role="dialog" aria-modal="true" aria-labelledby="manual-score-title">
        <header class="profile-modal-header"><h2 id="manual-score-title">手动打分</h2><button data-dialog-close type="button" aria-label="关闭手动打分" @click="closeManualScore">×</button></header>
        <form class="profile-modal-body manual-score-form" @submit.prevent="saveManualScore">
          <label class="manual-score-field"><span>Lenovo ID</span><input :value="manualScoreTargetId" aria-label="Lenovo ID" type="text" readonly /></label>
          <label class="manual-score-field"><span>用户分</span><span class="manual-score-number"><input :value="manualScoreTarget?.score ?? ''" aria-label="用户分" type="text" readonly /><small>分</small></span></label>
          <fieldset class="manual-score-direction">
            <legend>加/减分</legend>
            <label><input v-model="manualScoreForm.direction" type="radio" value="add" /> 加分</label>
            <label><input v-model="manualScoreForm.direction" type="radio" value="subtract" /> 减分</label>
          </fieldset>
          <label class="manual-score-field"><span>分数</span><span class="manual-score-number"><input ref="manualScoreValueInput" v-model.number="manualScoreForm.value" type="number" min="1" step="1" placeholder="请输入" @input="manualScoreError = ''" /><small>分</small></span></label>
          <label class="manual-score-field manual-score-field--textarea"><span>备注</span><textarea v-model="manualScoreForm.remark" rows="4" placeholder="请输入打分备注" @input="manualScoreError = ''"></textarea></label>
          <p v-if="manualScoreError" class="field-error" role="alert">{{ manualScoreError }}</p>
        </form>
        <footer class="profile-modal-footer"><button class="btn btn-primary" type="button" @click="saveManualScore">保存</button><button class="btn btn-secondary" type="button" @click="closeManualScore">关闭</button></footer>
      </section>
    </div>
  </main>
</template>

<style scoped>
.user-profile-page { display: grid; gap: var(--space-4, 16px); min-width: 0; overflow-x: clip; container-type: inline-size; color: var(--color-text); font-size: var(--text-sm, 13px); }
.profile-filter-surface, .profile-summary, .profile-list-section { display: grid; gap: var(--space-4, 16px); min-width: 0; }
.profile-filter-surface { padding: var(--space-4, 16px); border: 1px solid var(--color-border-subtle); border-radius: var(--radius-lg); background: var(--color-surface); }
.profile-filter-form { display: grid; gap: var(--space-3, 12px); min-width: 0; }
.profile-base-filters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-3, 12px); min-width: 0; }
.profile-base-filters > * { min-width: 0; }
.profile-base-filters > [data-filter-span='2'] { grid-column: span 2; }
.profile-rule-layout { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: var(--space-3, 12px); min-width: 0; padding-block-start: var(--space-3, 12px); border-top: 1px solid var(--color-border-subtle); }
.profile-filter-form > .profile-filter-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2, 8px); margin-block-start: 0; }
.profile-filter-actions .btn, .profile-summary .btn, .profile-modal-footer .btn { height: var(--control-height-md, 36px); padding: 0 var(--space-4, 16px); }
.profile-filter-error, .field-error { margin: 0; color: var(--color-danger); font-size: var(--text-xs, 12px); }
.profile-summary { padding-block: var(--space-2, 8px); }
.custom-overview-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2, 8px); color: var(--color-text-secondary); font-size: var(--text-xs, 12px); }
.custom-overview-heading button { border: 0; background: transparent; color: var(--color-primary); cursor: pointer; }
.profile-table-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3, 12px); min-width: 0; }
.profile-table-toolbar > span { color: var(--color-text-secondary); }.profile-table-toolbar > strong { color: var(--color-primary); font-weight: 500; }
.profile-batch-actions { display: flex; flex: 1 1 auto; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2, 8px); min-width: 0; }
.profile-batch-actions button { min-height: var(--control-height-md, 36px); padding: 0 var(--space-3, 12px); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); cursor: pointer; white-space: nowrap; }
.profile-batch-actions button:disabled { color: var(--color-text-disabled); cursor: not-allowed; }
.profile-id { border: 0; padding: 0; background: transparent; color: var(--color-primary); cursor: pointer; white-space: nowrap; font-family: var(--font-mono); }
.profile-modal-layer { position: fixed; z-index: var(--z-modal, 1200); inset: 0; display: grid; place-items: center; padding: var(--space-4, 16px); background: var(--color-overlay, color-mix(in srgb, var(--color-text) 40%, transparent)); backdrop-filter: none; }
.profile-modal { display: flex; width: min(880px, 100%); max-height: calc(100dvh - 48px); flex-direction: column; overflow: hidden; border: 1px solid var(--color-border-subtle); border-radius: var(--radius-lg); background: var(--color-surface); box-shadow: var(--shadow-lg); }
.overview-modal { width: min(720px, 100%); }
.manual-score-modal { width: min(640px, 100%); }
.profile-modal-header, .profile-modal-footer { display: flex; flex: 0 0 auto; align-items: center; justify-content: space-between; gap: var(--space-3, 12px); padding: var(--space-4, 16px) var(--space-6, 24px); }
.profile-modal-header { border-bottom: 1px solid var(--color-border-subtle); }.profile-modal-header h2 { margin: 0; font-size: var(--text-lg, 18px); }.profile-modal-header button { width: 32px; height: 32px; border: 0; border-radius: var(--radius-md); background: transparent; cursor: pointer; }
.profile-overview-form { display: flex; flex: 1 1 auto; min-height: 0; flex-direction: column; }
.profile-modal-body { display: grid; gap: var(--space-4, 16px); min-height: 0; padding: var(--space-5, 20px) var(--space-6, 24px); overflow-y: auto; }
.profile-modal-footer { justify-content: flex-end; border-top: 1px solid var(--color-border-subtle); }
.overview-modal .profile-modal-body {
  grid-auto-rows: max-content;
  align-content: start;
  gap: var(--space-3, 12px);
  overscroll-behavior: contain;
}
.overview-modal .profile-modal-footer { flex-wrap: wrap; }
.overview-name-field { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2, 8px); min-width: 0; }
.overview-name-field > span { font-weight: 500; }
.overview-name-field b { color: var(--color-danger); }
.overview-name-field input[aria-invalid='true'] { border-color: var(--color-danger); }
.overview-name-field input:focus-visible { border-color: var(--color-primary); outline: none; box-shadow: var(--focus-ring); }
input, select, textarea { box-sizing: border-box; min-width: 0; padding: 0 var(--space-3, 12px); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); font: inherit; outline: none; }
input, select { height: 36px; }
textarea { padding-block: var(--space-2, 8px); resize: vertical; }
input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.manual-score-form { gap: var(--space-5, 20px); }
.manual-score-field { display: grid; grid-template-columns: 112px minmax(0, 1fr); align-items: center; gap: var(--space-3, 12px); max-width: 520px; }
.manual-score-field > span:first-child, .manual-score-direction legend { color: var(--color-text-secondary); }
.manual-score-number small { color: var(--color-text-tertiary); font-size: var(--text-xs, 12px); }
.manual-score-field input[readonly] { background: var(--color-bg-muted); color: var(--color-text-secondary); cursor: default; font-variant-numeric: tabular-nums; }
.manual-score-direction { display: grid; grid-template-columns: 112px repeat(2, auto) minmax(0, 1fr); align-items: center; gap: var(--space-4, 16px); margin: 0; padding: 0; border: 0; }
.manual-score-direction legend { display: contents; }
.manual-score-direction label { display: inline-flex; align-items: center; gap: var(--space-2, 8px); cursor: pointer; }
.manual-score-direction input { width: 16px; height: 16px; padding: 0; accent-color: var(--color-primary); }
.manual-score-number { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--space-2, 8px); }
.manual-score-field--textarea { align-items: start; }
.manual-score-field--textarea > span { padding-top: var(--space-2, 8px); }
@container (max-width: 1039px) {
  .profile-base-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .profile-batch-actions { justify-content: flex-start; }
}
@container (max-width: 839px) {
  .profile-rule-layout { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 719px) {
  .profile-base-filters { grid-template-columns: minmax(0, 1fr); }
  .profile-base-filters > [data-filter-span='2'] { grid-column: span 1; }
  .profile-filter-actions .btn { flex: 1 1 112px; }
  .manual-score-field { grid-template-columns: minmax(0, 1fr); }
  .manual-score-direction { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .manual-score-direction legend { display: block; grid-column: 1 / -1; }
  .profile-modal-header, .profile-modal-body, .profile-modal-footer { padding-inline: var(--space-4, 16px); }
}
</style>
