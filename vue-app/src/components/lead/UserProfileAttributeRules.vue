<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import DateRangePicker from '@/components/content/DateRangePicker.vue'
import RuleLogicToggle from '@/components/content/RuleLogicToggle.vue'
import PointsSelect from '@/views/points/PointsSelect.vue'
import {
  ATTRIBUTE_FIELD_DEFINITIONS,
  ATTRIBUTE_OPERATOR_LABELS,
  createDefaultAttributeRule,
  defaultAttributeValue,
  getAttributeDefinition,
  materializeAttributeDateRule,
  type AttributeField,
  type AttributeOperator,
  type AttributeRule,
  type RuleConnector
} from '@/services/userProfileAttributeRules'

const props = withDefaults(defineProps<{
  modelValue: AttributeRule[]
  ariaLabel?: string
}>(), {
  ariaLabel: '用户属性筛选规则'
})

const emit = defineEmits<{ 'update:modelValue': [rules: AttributeRule[]] }>()
const fieldOptions = ATTRIBUTE_FIELD_DEFINITIONS.map(({ field, label }) => ({ value: field, label }))
const rules = computed(() => props.modelValue)
const root = ref<HTMLFieldSetElement | null>(null)
const groupConnector = computed<RuleConnector | null>(() => {
  if (!rules.value.length) return 'and'
  const connector = rules.value[0].connector
  return rules.value.every(rule => rule.connector === connector) ? connector : null
})
const definitionFor = (rule: AttributeRule) => getAttributeDefinition(rule.field)
const requiresValue = (rule: AttributeRule) => !['empty', 'notEmpty'].includes(rule.operator)

function todayIso() {
  const value = new Date()
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-')
}

watch(() => props.modelValue, currentRules => {
  const nextRules = currentRules.map(rule => materializeAttributeDateRule(rule, todayIso()))
  if (nextRules.some((rule, index) => rule !== currentRules[index])) emit('update:modelValue', nextRules)
}, { immediate: true })

function replaceRules(next: AttributeRule[]) {
  emit('update:modelValue', next)
}

function addRule() {
  replaceRules([...rules.value, { ...createDefaultAttributeRule(), connector: groupConnector.value || 'and' }])
  nextTick(() => root.value?.querySelector<HTMLInputElement>('.attribute-rule-row:last-child [role="combobox"]')?.focus())
}

function setGroupConnector(connector: RuleConnector) {
  replaceRules(rules.value.map(rule => ({ ...rule, connector })))
}

function removeRule(index: number) {
  replaceRules(rules.value.filter((_, ruleIndex) => ruleIndex !== index))
  nextTick(() => root.value?.querySelector<HTMLButtonElement>('.rule-add')?.focus())
}

function changeField(rule: AttributeRule) {
  const definition = definitionFor(rule)
  rule.operator = definition.operators[0]
  rule.valueMode = definition.valueType === 'date' ? 'point' : 'single'
  rule.value = defaultAttributeValue(rule.field)
  rule.valueEnd = ''
}

function changeOperator(rule: AttributeRule) {
  if (!requiresValue(rule)) {
    rule.value = ''
    rule.valueEnd = ''
    return
  }
  const definition = definitionFor(rule)
  if (!rule.value) rule.value = defaultAttributeValue(rule.field)
  if (rule.operator === 'between' && !rule.valueEnd) rule.valueEnd = rule.value
  if (rule.operator !== 'between') rule.valueEnd = ''
  if (definition.valueType === 'date' && rule.valueMode === 'single') rule.valueMode = 'point'
}

function updateField(rule: AttributeRule, value: string) {
  rule.field = value as AttributeField
  changeField(rule)
}

function updateOperator(rule: AttributeRule, value: string) {
  rule.operator = value as AttributeOperator
  changeOperator(rule)
}

function onDateRangeChange(rule: AttributeRule, range: { start: string; end: string }) {
  rule.valueMode = range.start === range.end ? 'point' : 'range'
}
</script>

<template>
  <fieldset ref="root" class="profile-rule-group attribute-rule-group" :aria-label="ariaLabel">
    <legend class="rule-group-legend">用户属性</legend>
    <div class="rule-group-header">
      <span class="rule-group-title" aria-hidden="true">用户属性</span>
      <div class="rule-toolbar">
        <button class="rule-add" type="button" @click="addRule"><span aria-hidden="true">＋</span> 添加属性规则</button>
      </div>
    </div>

    <div class="rule-group-relations">
      <RuleLogicToggle :model-value="groupConnector" :disabled="!rules.length" label="组内关系" aria-label="用户属性组内关系" @update:model-value="setGroupConnector" />
    </div>
    <p v-if="!rules.length" class="rule-empty">暂无属性规则</p>

    <div v-for="(rule, index) in rules" :key="rule.id" class="attribute-rule-row">
      <PointsSelect
        class="rule-select"
        :model-value="rule.field"
        :label="`第 ${index + 1} 条属性字段`"
        :options="fieldOptions"
        :searchable="fieldOptions.length > 10"
        placeholder="搜索属性字段"
        empty-text="未找到匹配字段"
        hide-label
        @update:model-value="updateField(rule, $event)"
      />

      <PointsSelect
        class="rule-select"
        :model-value="rule.operator"
        :label="`第 ${index + 1} 条属性条件`"
        :options="definitionFor(rule).operators.map(value => ({ value, label: ATTRIBUTE_OPERATOR_LABELS[value] }))"
        hide-label
        @update:model-value="updateOperator(rule, $event)"
      />

      <template v-if="requiresValue(rule)">
        <template v-if="definitionFor(rule).valueType === 'date'">
          <DateRangePicker
            v-model:start="rule.value"
            v-model:end="rule.valueEnd"
            :label="`第 ${index + 1} 条日期范围`"
            @change="onDateRangeChange(rule, $event)"
          />
        </template>

        <PointsSelect
          v-else-if="definitionFor(rule).valueType === 'enum'"
          v-model="rule.value"
          class="rule-select"
          :label="`第 ${index + 1} 条属性值`"
          :options="(definitionFor(rule).options || []).map(value => ({ value, label: value }))"
          hide-label
        />

        <input v-else-if="definitionFor(rule).valueType === 'text'" v-model.trim="rule.value" type="text" placeholder="请输入 Sales ITcode" :aria-label="`第 ${index + 1} 条 Sales ITcode`" />

        <template v-else-if="definitionFor(rule).valueType === 'integer'">
          <input v-model="rule.value" type="number" min="2" step="1" placeholder="请输入大于 1 的整数" :aria-label="`第 ${index + 1} 条整数值`" />
          <template v-if="rule.operator === 'between'">
            <span class="attribute-range-separator" aria-hidden="true">至</span>
            <input v-model="rule.valueEnd" type="number" min="2" step="1" placeholder="请输入大于 1 的整数" :aria-label="`第 ${index + 1} 条区间结束值`" />
          </template>
        </template>
      </template>

      <button class="rule-remove" type="button" :aria-label="`删除第 ${index + 1} 条属性规则`" @click="removeRule(index)">×</button>
    </div>
  </fieldset>
</template>

<style scoped>
.profile-rule-group { display: grid; gap: var(--space-3, 12px); min-width: 0; margin: 0; padding: var(--space-3, 12px); border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); background: var(--color-bg-subtle); }
.rule-group-legend { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.rule-group-header { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2, 8px); min-width: 0; min-height: 32px; }
.rule-group-title { flex: 0 0 auto; color: var(--color-text); font-size: var(--text-sm, 13px); font-weight: 600; }
.rule-toolbar { display: flex; align-items: center; gap: var(--space-2, 8px); margin-inline-start: auto; }
.rule-add { min-height: 32px; padding-inline: var(--space-2, 8px); border: 0; border-radius: var(--radius-md); background: transparent; color: var(--color-primary); font: inherit; cursor: pointer; }
.rule-add:hover { background: var(--color-primary-subtle); }
.attribute-rule-row {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
  min-width: 0;
  padding: var(--space-3, 12px);
  padding-inline-end: calc(var(--control-height-sm, 28px) + 2 * var(--space-2, 8px));
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}
.attribute-rule-row > .rule-select, .attribute-rule-row > input { flex: 1 1 128px; }
.attribute-rule-row > :deep(.date-range-picker) { flex: 1 0 100%; min-width: 0; }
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
.attribute-range-separator { color: var(--color-text-tertiary); }
.rule-group-relations { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2, 8px) var(--space-4, 16px); }
.rule-empty { margin: 0; color: var(--color-text-secondary); }
</style>
