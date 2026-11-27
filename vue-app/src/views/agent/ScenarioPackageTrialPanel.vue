<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { createScenarioSimulationRequest, evaluateScenarioTrialForSubmit, isScenarioSimulationCurrent, runScenarioSimulation } from '@/domain/scenarioPackageTesting.js'
import type { ScenarioSimulationReport, ScenarioSimulationRequest } from '@/domain/scenarioPackageTesting.js'
import { resolveScenarioChain } from '@/domain/scenarioSkillPackages.js'
import { getScenarioBranchKey, resolveScenarioBranchRoutes } from '@/domain/scenarioBranchDecision.js'
import type { ScenarioPackageActor, ScenarioSelectableSkill, ScenarioSkillPackageDraft } from '@/stores/scenarioSkillPackages'
import ScenarioTestReportSummary from './ScenarioTestReportSummary.vue'

const props = defineProps<{
  headerTarget?: string | HTMLElement | null
  draft: ScenarioSkillPackageDraft
  skills: ScenarioSelectableSkill[]
  actor: ScenarioPackageActor
  modelValue: ScenarioSimulationRequest
  report: ScenarioSimulationReport | null
  requiresConfirmation?: boolean
  disabled?: boolean
  simulate?: (draft: ScenarioSkillPackageDraft, request: ScenarioSimulationRequest, actor: ScenarioPackageActor) => ScenarioSimulationReport
}>()
const emit = defineEmits<{
  'update:modelValue': [request: ScenarioSimulationRequest]
  'update:report': [report: ScenarioSimulationReport | null]
  'edit-chain': [stepId?: string]
  running: [running: boolean]
}>()

type TrialNode = ScenarioSimulationReport['nodes'][number] & { errors?: string[] }
const running = ref(false)
const error = ref('')
const activeNodeId = ref('')
const progressReport = ref<ScenarioSimulationReport | null>(null)
const nodeProgress = ref<Record<string, 'waiting' | 'running'>>({})
const progressLabel = ref('')
let runSequence = 0
let finishDelay: (() => void) | undefined
const displayedReport = computed(() => running.value ? progressReport.value : props.report)


const locked = computed(() => props.disabled || running.value)
const orderedSteps = computed(() => {
  const byId = new Map(props.draft.steps.map(step => [step.id, step]))
  const resolution = resolveScenarioChain(props.draft.steps)
  return (resolution.ok ? resolution.steps : props.draft.steps).flatMap(step => {
    const source = byId.get(step.id)
    return source ? [source] : []
  })
})
const stale = computed(() => Boolean(props.report && !isScenarioSimulationCurrent(props.report, props.draft, props.skills, props.modelValue)))
const trialDecision = computed(() => evaluateScenarioTrialForSubmit({ ...props.draft, testRequest: props.modelValue, testReport: props.report || undefined }, props.skills))
const waitingForDecision = computed(() => Boolean(props.report && resolveScenarioBranchRoutes(orderedSteps.value, props.report.request.matchedBranchKeys || [], props.report.request.activeOptionalStepIds, props.report.request.unknownDecisionIds || []).decisions.some(decision => decision.status === 'waiting')))
const needsWorkflowConfirmation = computed(() => Boolean(props.requiresConfirmation && !props.modelValue.workflowConfirmed))

watch([() => props.report?.id, () => orderedSteps.value.map(step => step.id).join('\u0000')], ([reportId], previous) => {
  const nodeIds = new Set(orderedSteps.value.map(step => step.id))
  if (reportId && reportId !== previous?.[0]) {
    activeNodeId.value = props.report?.nodes.find(node => nodeIds.has(node.id) && nodeHasError(node))?.id || orderedSteps.value[0]?.id || ''
  } else if (!nodeIds.has(activeNodeId.value)) {
    activeNodeId.value = orderedSteps.value[0]?.id || ''
  }
}, { immediate: true })

function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T }
function nodeHasError(node: TrialNode) { return node.status === 'blocked' || Boolean(node.errors?.length) }
function copyRequest(): ScenarioSimulationRequest {
  const retry = props.modelValue.mockDataPhase === 'retry' || props.report?.request.mockDataMode === 'mixed-feedback'
  return { ...props.modelValue, mockDataMode: 'mixed-feedback', ...(retry ? { mockDataPhase: 'retry' as const } : {}), activeOptionalStepIds: [...props.modelValue.activeOptionalStepIds], matchedBranchKeys: [...(props.modelValue.matchedBranchKeys ?? createScenarioSimulationRequest(props.draft).matchedBranchKeys ?? [])], unknownDecisionIds: [...(props.modelValue.unknownDecisionIds || [])], confirmedStepIds: [...props.modelValue.confirmedStepIds], approvedStepIds: [], sampleOutputs: {} }
}
function isConditionalNode(nodeId: string) {
  return orderedSteps.value.some(step => step.id === nodeId && step.kind === 'conditional')
}
async function confirmWorkflowAndRetry() {
  if (locked.value || !needsWorkflowConfirmation.value) return
  const request = copyRequest()
  request.workflowConfirmed = true
  await runTrial(request)
}
async function toggleBranchAndRetry(nodeId: string) {
  if (locked.value || !isConditionalNode(nodeId)) return
  const request = copyRequest()
  request.activeOptionalStepIds = request.activeOptionalStepIds.includes(nodeId)
    ? request.activeOptionalStepIds.filter(id => id !== nodeId)
    : [...request.activeOptionalStepIds, nodeId]
  request.workflowConfirmed = false
  await runTrial(request)
}
function decisionForNode(nodeId: string) {
  return orderedSteps.value.find(step => step.id === nodeId)?.branchDecision
}
function branchName(targetId: string) {
  return orderedSteps.value.find(step => step.id === targetId)?.name || targetId
}
async function toggleDecisionBranchAndRetry(sourceId: string, targetId: string) {
  const branch = decisionForNode(sourceId)?.branches.find(item => item.targetId === targetId)
  if (locked.value || !branch || branch.isDefault) return
  const request = copyRequest()
  const key = getScenarioBranchKey(sourceId, targetId)
  const matched = request.matchedBranchKeys || []
  request.matchedBranchKeys = matched.includes(key) ? matched.filter(item => item !== key) : [...matched, key]
  request.unknownDecisionIds = (request.unknownDecisionIds || []).filter(id => id !== sourceId)
  request.workflowConfirmed = false
  await runTrial(request)
}
function updateInput(input: string) {
  if (locked.value) return
  emit('update:modelValue', { ...copyRequest(), input, workflowConfirmed: false })
}
async function toggleUnknownAndRetry(sourceId: string) {
  if (locked.value || !decisionForNode(sourceId)) return
  const request = copyRequest()
  const unknown = request.unknownDecisionIds || []
  request.unknownDecisionIds = unknown.includes(sourceId) ? unknown.filter(id => id !== sourceId) : [...unknown, sourceId]
  request.workflowConfirmed = false
  await runTrial(request)
}
function cancelTrial() {
  runSequence += 1
  finishDelay?.()
  finishDelay = undefined
  progressReport.value = null
  nodeProgress.value = {}
  progressLabel.value = ''
  if (running.value) {
    running.value = false
    emit('running', false)
  }
}
function returnToChain(nodeId?: string) {
  if (props.disabled) return
  cancelTrial()
  emit('edit-chain', nodeId)
}
function pauseForProgress() {
  return new Promise<void>(resolve => {
    const timer = setTimeout(finish, 350)
    function finish() { clearTimeout(timer); finishDelay = undefined; resolve() }
    finishDelay = finish
  })
}
async function runTrial(requestOverride?: ScenarioSimulationRequest) {
  if (locked.value) return
  error.value = ''
  const request = clone(requestOverride || copyRequest())
  const draft = clone(props.draft)
  const skills = clone(props.skills)
  const actor = clone(props.actor)
  emit('update:modelValue', clone(request))
  emit('update:report', null)
  progressReport.value = null
  nodeProgress.value = Object.fromEntries(orderedSteps.value.map(step => [step.id, 'waiting']))
  progressLabel.value = '正在生成模拟执行计划…'
  running.value = true
  emit('running', true)
  const sequence = ++runSequence
  const current = () => sequence === runSequence && !props.disabled
  try {
    await nextTick()
    if (!current()) return
    await pauseForProgress()
    if (!current()) return
    const report = props.simulate
      ? props.simulate(draft, request, actor)
      : runScenarioSimulation(draft, skills, request, actor)
    progressReport.value = { ...report, nodes: [] }
    for (const [index, node] of report.nodes.entries()) {
      if (!current()) return
      activeNodeId.value = node.id
      nodeProgress.value = { ...nodeProgress.value, [node.id]: 'running' }
      progressLabel.value = `模拟执行节点 ${index + 1}/${report.nodes.length}：${node.name}`
      await pauseForProgress()
      if (!current()) return
      const nextProgress = { ...nodeProgress.value }
      delete nextProgress[node.id]
      nodeProgress.value = nextProgress
      progressReport.value = { ...report, nodes: [...(progressReport.value?.nodes || []), node] }
    }
    if (!current()) return
    if (!isScenarioSimulationCurrent(report, props.draft, props.skills, props.modelValue) || JSON.stringify(props.actor) !== JSON.stringify(actor)) {
      throw new Error('配置或权限已变化，本轮结果未保存，请重新试运行。')
    }
    activeNodeId.value = report.nodes.find(nodeHasError)?.id || orderedSteps.value[0]?.id || ''
    emit('update:report', report)
  } catch (cause) {
    if (!current()) return
    emit('update:report', null)
    error.value = cause instanceof Error ? cause.message : '试运行未完成，请检查配置后重试。'
  } finally {
    if (sequence === runSequence) {
      progressReport.value = null
      nodeProgress.value = {}
      progressLabel.value = ''
      running.value = false
      emit('running', false)
    }
  }
}
watch(() => props.disabled, disabled => { if (disabled && running.value) cancelTrial() })
onBeforeUnmount(cancelTrial)
onDeactivated(cancelTrial)
defineExpose({ runTrial, cancelTrial })
</script>

<template>
  <section class="scenario-trial-panel" aria-label="场景技能包试运行">
    <ScenarioTestReportSummary :header-target="headerTarget" :report="displayedReport" :steps="orderedSteps" :node-progress="nodeProgress" :progress-label="progressLabel" :stale="stale" :running="running" :active-node-id="activeNodeId" :heading-level="2" results-only @select-node="activeNodeId = $event">
      <template #actions>
        <button v-if="needsWorkflowConfirmation" class="btn btn-secondary" data-workflow-confirm type="button" :disabled="locked" @click="confirmWorkflowAndRetry()">模拟确认工作流并重试</button>
        <button class="btn btn-secondary" type="button" :disabled="disabled" @click="returnToChain()">返回编排</button>
        <button class="btn btn-primary trial-run-button" data-trial-run type="button" :disabled="locked || !draft.steps.length" @click="runTrial()">{{ running ? '正在试运行…' : report ? '重新试运行' : '开始试运行' }}</button>
      </template>
      <template #status>
        <label v-if="!disabled" class="trial-request">
          <span>试运行需求（选填）</span>
          <textarea :value="modelValue.input" :disabled="locked" rows="2" placeholder="可补充本次试运行的具体需求；不填写时按节点配置执行。" @input="updateInput(($event.target as HTMLTextAreaElement).value)"></textarea>
        </label>
        <p v-if="error" class="trial-error" data-trial-status role="alert">{{ error }}</p>
        <p v-else-if="disabled" class="trial-help" data-trial-status>当前仅可查看试运行记录。</p>
        <p v-else-if="!running && stale" class="trial-warning" data-trial-status role="status">配置已变化，请重新试运行后再提交审核。</p>
        <p v-else-if="!running && report && waitingForDecision" class="trial-warning" data-trial-status role="status">本轮已暂停：分支条件无法判断。请补充试运行需求，取消“模拟无法判断”并确认命中条件后重试。</p>
        <p v-else-if="!running && report && !trialDecision.ok && !report.nodes.some(nodeHasError)" class="trial-warning" data-trial-status role="status">当前报告不满足提交条件，请重新试运行以查看节点报错和修改建议。</p>
        <p v-else-if="!running && report && !trialDecision.ok" class="trial-error" data-trial-status role="alert">本轮存在错误，不能提交。请查看节点提示，返回编排修改后重新试运行。</p>
        <p v-else-if="!running && report && trialDecision.ok" class="trial-success" data-trial-status role="status">本轮试运行已完成，所有执行节点均无错误，可以提交审核。</p>
      </template>
      <template #node-actions="{ node }">
        <fieldset v-if="decisionForNode(node.id)" class="trial-branch-decision" :disabled="locked">
          <legend>分支决策 · {{ decisionForNode(node.id)?.mode === 'all-match' ? '全部匹配' : '首个匹配' }}</legend>
          <p class="trial-help">勾选本轮模拟满足的条件；{{ decisionForNode(node.id)?.mode === 'all-match' ? '执行所有满足条件的分支' : '按编号只执行第一个满足条件的分支' }}，均不满足时执行默认分支；未设默认分支则跳过。</p>
          <label><input type="checkbox" :checked="modelValue.unknownDecisionIds?.includes(node.id) || false" @change="toggleUnknownAndRetry(node.id)"><span>模拟无法判断</span></label>
          <p v-if="modelValue.unknownDecisionIds?.includes(node.id)" class="trial-help">无法判断时按节点配置处理。可补充试运行需求，取消“模拟无法判断”并选择命中条件后重试。</p>
          <label v-for="(branch, index) in decisionForNode(node.id)?.branches" :key="branch.targetId">
            <input v-if="!branch.isDefault" type="checkbox" :checked="modelValue.matchedBranchKeys?.includes(getScenarioBranchKey(node.id, branch.targetId)) || false" @change="toggleDecisionBranchAndRetry(node.id, branch.targetId)">
            <span>{{ index + 1 }}. {{ branchName(branch.targetId) }} · {{ branch.isDefault ? '默认分支' : branch.condition || '条件未填写' }}</span>
          </label>
        </fieldset>
        <div class="trial-node-actions">
          <button v-if="isConditionalNode(node.id)" class="btn btn-secondary" :data-node-branch="node.id" type="button" :disabled="locked" @click="toggleBranchAndRetry(node.id)">{{ modelValue.activeOptionalStepIds.includes(node.id) ? '跳过此分支重试' : '测试此分支' }}</button>
          <button class="btn btn-secondary" :data-node-edit="node.id" type="button" :disabled="disabled" :aria-label="`返回修改节点 ${node.name}`" @click="returnToChain(node.id)">返回修改</button>
        </div>
      </template>
    </ScenarioTestReportSummary>
  </section>
</template>

<style scoped>
.scenario-trial-panel { container-type: inline-size; container-name: scenario-trial; width: 100%; min-width: 0; color: var(--color-text); font-size: var(--text-sm, 13px); line-height: 1.6; overflow-wrap: anywhere; }
.scenario-trial-panel :deep(.content-section-header__heading) { flex-basis: auto; }
.scenario-trial-panel p { margin: 0; }
.trial-help { color: var(--color-text-secondary); font-size: var(--text-xs, 12px); }
.trial-error { color: var(--color-danger); }
.trial-success { color: var(--color-success); }
.trial-warning { color: var(--color-warning); }
.trial-request { display: grid; gap: 8px; min-width: 0; }
.trial-request textarea { width: 100%; min-width: 0; resize: vertical; }
.trial-run-button { white-space: nowrap; }
.trial-branch-decision { display: grid; gap: 8px; margin: 0 0 12px; padding: 12px; border: 1px solid var(--color-border); border-radius: var(--radius-md); }
.trial-branch-decision label { display: flex; gap: 8px; align-items: flex-start; }
.trial-node-actions { display: flex; flex-wrap: wrap; gap: 8px; }
@container scenario-trial (max-width: 719px) { .trial-run-button { flex: 1 1 auto; } }
</style>
