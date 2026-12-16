<script setup lang="ts">
import { computed } from 'vue'
import { resolveScenarioChain } from '@/domain/scenarioSkillPackages.js'
import { getScenarioNodeNumbers } from '@/domain/scenarioGraphPresentation.js'
import type { ScenarioPinnedStep } from '@/stores/scenarioSkillPackages'

const props = defineProps<{ steps: ScenarioPinnedStep[] }>()
const resolution = computed(() => resolveScenarioChain(props.steps))
const orderedSteps = computed(() => resolution.value.ok ? resolution.value.steps : props.steps)
const nodeNumbers = computed(() => getScenarioNodeNumbers(props.steps))
</script>

<template>
  <div class="scenario-step-summary" aria-label="执行链路节点列表">
    <p v-if="!steps.length" class="scenario-step-note">暂无节点。</p>
    <template v-else>
      <p v-if="!resolution.ok" class="scenario-step-warning">链路尚未连接完整，请返回编排检查。</p>
      <ol class="scenario-step-list">
        <li v-for="step in orderedSteps" :key="step.id" :data-graph-node="step.id">
          <span class="scenario-step-index">{{ nodeNumbers[step.id] }}</span>
          <div class="scenario-step-content">
            <strong>{{ step.name }}</strong>
            <p>
              <span>{{ step.kind === 'conditional' ? '条件步骤' : '必需步骤' }}</span>
              <span>最新发布版本 {{ step.currentPublishedVersion || step.pinnedVersion }}</span>
              <span>来源菜单 {{ step.menu }}</span>
            </p>
            <small v-if="step.kind === 'conditional'">条件文本：{{ step.condition || '尚未填写' }}</small>
            <template v-if="step.branchDecision">
              <small>分支决策：{{ step.branchDecision.mode === 'all-match' ? '全部匹配，执行所有满足条件的分支' : '首个匹配，按顺序只执行第一个满足条件的分支' }}</small>
              <small v-for="(branch, index) in step.branchDecision.branches" :key="branch.targetId">{{ index + 1 }}. {{ steps.find(item => item.id === branch.targetId)?.name || branch.targetId }} · {{ branch.isDefault ? '默认分支' : branch.condition || '条件未填写' }}</small>
            </template>
          </div>
        </li>
      </ol>
    </template>
  </div>
</template>

<style scoped>
.scenario-step-summary { min-width: 0; color: var(--color-text); overflow-wrap: anywhere; }
.scenario-step-note { margin: 0; color: var(--color-text-secondary); }
.scenario-step-warning { margin: 0 0 8px; color: var(--color-warning); }
.scenario-step-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.scenario-step-list li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; padding: 12px; border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); }
.scenario-step-index { display: grid; min-width: 28px; height: 28px; padding: 0 4px; box-sizing: border-box; place-items: center; border-radius: 9999px; background: var(--color-primary-subtle); color: var(--color-primary); font-size: var(--text-xs, 12px); font-weight: 700; }
.scenario-step-content { min-width: 0; }
.scenario-step-list p { display: flex; flex-wrap: wrap; gap: 8px 12px; margin: 4px 0 0; color: var(--color-text-secondary); font-size: var(--text-xs, 12px); }
.scenario-step-list small { display: block; margin-top: 8px; color: var(--color-text-tertiary); font-size: var(--text-xs, 12px); }
</style>
