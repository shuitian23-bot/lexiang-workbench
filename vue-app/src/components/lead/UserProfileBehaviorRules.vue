<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import DateRangePicker from '@/components/content/DateRangePicker.vue'
import RuleLogicToggle from '@/components/content/RuleLogicToggle.vue'
import PointsSelect from '@/views/points/PointsSelect.vue'
import {
  BEHAVIOR_DATE_MODE_OPTIONS,
  BEHAVIOR_DEFINITIONS,
  BEHAVIOR_METRIC_OPERATOR_OPTIONS,
  createDefaultBehaviorRule,
  getBehaviorDefinition,
  getBehaviorDimensionDefinition,
  type BehaviorAction,
  type BehaviorDateMode,
  type BehaviorDimension,
  type BehaviorDimensionOperator,
  type BehaviorMetricOperator,
  type BehaviorRule
} from '@/services/userProfileBehaviorRules'
import type { RuleConnector } from '@/services/userProfileAttributeRules'

const props = withDefaults(defineProps<{ modelValue: BehaviorRule[]; ariaLabel?: string }>(), {
  ariaLabel: '用户行为筛选规则'
})
const emit = defineEmits<{ 'update:modelValue': [rules: BehaviorRule[]] }>()
const actionOptions = BEHAVIOR_DEFINITIONS.map(({ action, label }) => ({ value: action, label }))
const dimensionOperatorOptions = [{ value: 'equals', label: '=' }, { value: 'notEquals', label: '≠' }]
const rules = computed(() => props.modelValue)
const root = ref<HTMLFieldSetElement | null>(null)
const groupConnector = computed<RuleConnector | null>(() => {
  if (!rules.value.length) return 'and'
  const connector = rules.value[0].connector
  return rules.value.every(rule => rule.connector === connector) ? connector : null
})
const definition = (rule: BehaviorRule) => getBehaviorDefinition(rule.action)
const dimensionDefinition = (rule: BehaviorRule) => getBehaviorDimensionDefinition(rule.action, rule.dimension)

function replaceRules(next: BehaviorRule[]) { emit('update:modelValue', next) }
function addRule() {
  replaceRules([...rules.value, { ...createDefaultBehaviorRule(), connector: groupConnector.value || 'and' }])
  nextTick(() => root.value?.querySelector<HTMLInputElement>('.behavior-rule-row:last-child [role="combobox"]')?.focus())
}

function removeRule(index: number) {
  replaceRules(rules.value.filter((_, ruleIndex) => ruleIndex !== index))
  nextTick(() => root.value?.querySelector<HTMLButtonElement>('.rule-add')?.focus())
}

function setGroupConnector(connector: RuleConnector) {
  replaceRules(rules.value.map(rule => ({ ...rule, connector })))
}

function onActionChange(rule: BehaviorRule, value: string) {
  const action = value as BehaviorAction
  const next = createDefaultBehaviorRule(action)
  Object.assign(rule, next, {
    id: rule.id, connector: rule.connector, dateMode: rule.dateMode,
    dateValue: rule.dateValue, dateEnd: rule.dateEnd
  })
}

function onDimensionChange(rule: BehaviorRule, value: string) {
  rule.dimension = value as BehaviorDimension
  const next = dimensionDefinition(rule)
  rule.dimensionValue = next?.options?.[0] || ''
}

function onDateModeChange(rule: BehaviorRule, value: string) {
  const wasCalendarMode = rule.dateMode === 'point' || rule.dateMode === 'range'
  const start = wasCalendarMode && rule.dateValue ? rule.dateValue : '2026-01-01'
  rule.dateMode = value as BehaviorDateMode
  if (rule.dateMode === 'point') {
    rule.dateValue = start
    rule.dateEnd = ''
  } else if (rule.dateMode === 'range') {
    rule.dateValue = start
    rule.dateEnd = (wasCalendarMode && rule.dateEnd) || start
  } else if (rule.dateMode === 'pastDays') {
    rule.dateValue = '7'
    rule.dateEnd = ''
  } else {
    rule.dateValue = ''
    rule.dateEnd = ''
  }
}

function onMetricOperatorChange(rule: BehaviorRule, value: string) {
  rule.metricOperator = value as BehaviorMetricOperator
  rule.metricValueEnd = rule.metricOperator === 'between' ? (rule.metricValueEnd || rule.metricValue) : null
}
</script>

<template>
  <fieldset ref="root" class="behavior-rule-group" :aria-label="ariaLabel">
    <legend class="rule-group-legend">用户行为</legend>
    <div class="rule-group-header">
      <span class="rule-group-title" aria-hidden="true">用户行为</span>
      <div class="rule-toolbar">
        <button class="rule-add" type="button" @click="addRule"><span aria-hidden="true">＋</span> 添加行为规则</button>
      </div>
    </div>

    <div class="rule-group-relations">
      <RuleLogicToggle :model-value="groupConnector" :disabled="!rules.length" label="组内关系" aria-label="用户行为组内关系" @update:model-value="setGroupConnector" />
      <slot name="relations" />
    </div>
    <p v-if="!rules.length" class="rule-empty">暂无行为规则</p>

    <div v-for="(rule, index) in rules" :key="rule.id" class="behavior-rule-row">
      <div class="behavior-timing">
        <PointsSelect
          class="rule-select"
          :model-value="rule.dateMode"
          :label="`第 ${index + 1} 条行为时间类型`"
          :options="BEHAVIOR_DATE_MODE_OPTIONS"
          hide-label
          @update:model-value="onDateModeChange(rule, $event)"
        />
        <DateRangePicker
          v-if="rule.dateMode === 'point' || rule.dateMode === 'range'"
          :key="rule.dateMode"
          v-model:start="rule.dateValue"
          v-model:end="rule.dateEnd"
          :mode="rule.dateMode === 'point' ? 'single' : 'range'"
          :label="`第 ${index + 1} 条行为日期${rule.dateMode === 'point' ? '' : '区间'}`"
        />
        <label v-else-if="rule.dateMode === 'pastDays'" class="behavior-days"><input :value="rule.dateValue" type="number" min="1" step="1" :aria-label="`第 ${index + 1} 条过去天数`" @input="rule.dateValue = ($event.target as HTMLInputElement).value" /><span>天</span></label>
      </div>

      <div class="behavior-event">
        <PointsSelect
          class="rule-select"
          :model-value="rule.action"
          :label="`第 ${index + 1} 条用户行为`"
          :options="actionOptions"
          :searchable="actionOptions.length > 10"
          placeholder="搜索用户行为"
          empty-text="未找到匹配行为"
          hide-label
          @update:model-value="onActionChange(rule, $event)"
        />

        <template v-if="definition(rule).dimensions.length">
          <PointsSelect
            class="rule-select"
            :model-value="rule.dimension"
            :label="`第 ${index + 1} 条业务筛选项`"
            :options="definition(rule).dimensions.map(({ field, label }) => ({ value: field, label }))"
            hide-label
            @update:model-value="onDimensionChange(rule, $event)"
          />
          <PointsSelect
            class="rule-select"
            :model-value="rule.dimensionOperator"
            :label="`第 ${index + 1} 条业务筛选条件`"
            :options="dimensionOperatorOptions"
            hide-label
            @update:model-value="rule.dimensionOperator = $event as BehaviorDimensionOperator"
          />
          <PointsSelect
            v-if="dimensionDefinition(rule)?.valueType === 'enum'"
            v-model="rule.dimensionValue"
            class="rule-select"
            :label="`第 ${index + 1} 条业务筛选变量`"
            :options="(dimensionDefinition(rule)?.options || []).map(value => ({ value, label: value }))"
            hide-label
          />
          <input v-else v-model.trim="rule.dimensionValue" type="text" :placeholder="dimensionDefinition(rule)?.placeholder || '请输入'" :aria-label="`第 ${index + 1} 条业务筛选变量`" />
        </template>
      </div>

      <div class="behavior-metric" role="group" :aria-label="`第 ${index + 1} 条${definition(rule).metricLabel}`">
        <span>{{ definition(rule).metricLabel }}</span>
        <PointsSelect
          class="metric-operator-select"
          :model-value="rule.metricOperator"
          :label="`第 ${index + 1} 条统计条件`"
          :options="BEHAVIOR_METRIC_OPERATOR_OPTIONS"
          hide-label
          @update:model-value="onMetricOperatorChange(rule, $event)"
        />
        <input v-model.number="rule.metricValue" type="number" min="2" step="1" placeholder="大于 1 的整数" :aria-label="`第 ${index + 1} 条统计值`" />
        <template v-if="rule.metricOperator === 'between'">
          <span class="range-separator" aria-hidden="true">至</span>
          <input v-model.number="rule.metricValueEnd" type="number" min="2" step="1" placeholder="大于 1 的整数" :aria-label="`第 ${index + 1} 条统计区间结束值`" />
        </template>
        <span>{{ definition(rule).metricUnit }}</span>
      </div>

      <button class="rule-remove" type="button" :aria-label="`删除第 ${index + 1} 条行为规则`" @click="removeRule(index)">×</button>
    </div>
  </fieldset>
</template>

<style scoped>
.behavior-rule-group { display: grid; gap: var(--space-3, 12px); min-width: 0; margin: 0; padding: var(--space-3, 12px); border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); background: var(--color-bg-subtle); container-type: inline-size; }
.rule-group-legend { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.rule-group-header { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2, 8px); min-width: 0; min-height: 32px; }
.rule-group-title { flex: 0 0 auto; color: var(--color-text); font-size: var(--text-sm, 13px); font-weight: 600; }
.rule-toolbar { display: flex; align-items: center; gap: var(--space-2, 8px); margin-inline-start: auto; }
.rule-add { min-height: 32px; padding-inline: var(--space-2, 8px); border: 0; border-radius: var(--radius-md); background: transparent; color: var(--color-primary); font: inherit; cursor: pointer; }
.rule-add:hover { background: var(--color-primary-subtle); }
.behavior-rule-row {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2, 8px);
  min-width: 0;
  padding: var(--space-3, 12px);
  padding-inline-end: calc(var(--control-height-sm, 28px) + 2 * var(--space-2, 8px));
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}
.behavior-timing, .behavior-event {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2, 8px);
  min-width: 0;
}
:is(.behavior-timing, .behavior-event) > :is(.rule-select, input) { flex: 1 1 132px; }
input { box-sizing: border-box; min-width: 0; height: var(--control-height-md, 36px); padding: 0 var(--space-3, 12px); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); font: inherit; font-size: var(--text-sm, 13px); }
input:focus-visible, .rule-add:focus-visible, .rule-remove:focus-visible { border-color: var(--color-primary); outline: none; box-shadow: var(--focus-ring); }
.rule-remove {
  position: absolute;
  inset-block-start: var(--space-2, 8px);
  inset-inline-end: var(--space-2, 8px);
  display: grid;
  width: var(--control-height-sm, 28px);
  height: var(--control-height-sm, 28px);
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  cursor: pointer;
}
.rule-remove:hover { background: var(--color-primary-subtle); }
.behavior-timing > :deep(.date-range-picker) { flex: 2 1 230px; }
.behavior-days { display: inline-flex; flex: 1 1 140px; align-items: center; gap: var(--space-2, 8px); min-width: 0; color: var(--color-text-secondary); white-space: nowrap; }
.behavior-days input { width: 100%; }
.behavior-metric { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1, 4px); min-width: 0; color: var(--color-text-secondary); }
.behavior-metric .metric-operator-select { flex: 0 0 76px; }.behavior-metric input { flex: 1 1 112px; width: 112px; }
.range-separator { color: var(--color-text-tertiary); }
.rule-group-relations { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2, 8px) var(--space-4, 16px); }
.rule-empty { margin: 0; color: var(--color-text-secondary); }
</style>
