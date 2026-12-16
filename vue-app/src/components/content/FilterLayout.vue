<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, useSlots, watch } from 'vue'

const props = withDefaults(defineProps<{
  as?: string
  embedded?: boolean
  liveValues?: object
  applied?: object
  defaults?: object
  displayValues?: Record<string, string | undefined>
}>(), { as: 'form', embedded: false, liveValues: undefined, applied: undefined, defaults: undefined, displayValues: undefined })
const emit = defineEmits<{ remove: [keys: string[]] }>()
const layoutId = useId()
const slotsByName = useSlots()
const root = ref<HTMLElement>()
const buttons = ref<HTMLElement>()
const expanded = ref(false)
const columns = ref(4)
const actionColumn = ref('1 / -1')
const conditions = shallowRef<HTMLElement[]>([])
const overflow = shallowRef<HTMLElement[]>([])
const hasMore = computed(() => overflow.value.length > 0)
const activeConditions = computed(() => {
  const applied = (props.applied ?? props.liveValues) as Record<string, string> | undefined
  const defaults = props.defaults as Record<string, string> | undefined
  if (!applied) return []
  return conditions.value.flatMap(field => {
    const keys = (field.dataset.filterKeys || '').split(' ').filter(Boolean)
    if (!keys.some(key => applied[key] != null && applied[key] !== (defaults?.[key] ?? ''))) return []
    const select = field.querySelector('select')
    const values = keys.map(key => {
      const value = applied[key]
      const option = select && Array.from(select.options).find(item => item.value === value)
      return props.displayValues?.[key] || option?.text || value || '不限'
    })
    return [{ field, keys, label: field.dataset.filterName, value: values.join(' 至 ') }]
  })
})
const chips = computed(() => props.applied ? activeConditions.value : [])
const hiddenApplied = computed(() => activeConditions.value.filter(chip => overflow.value.includes(chip.field)).length)

let resize: ResizeObserver
let mutations: MutationObserver
let frame = 0
function layout() {
  const panel = root.value
  if (!panel || !panel.clientWidth) return
  const style = getComputedStyle(panel)
  const width = panel.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  const count = width >= 1040 ? 4 : width >= 720 ? 2 : 1
  columns.value = count
  const fields = Array.from(panel.querySelectorAll<HTMLElement>('[data-filter-condition]'))
  if (conditions.value.length !== fields.length || fields.some((field, i) => conditions.value[i] !== field)) conditions.value = fields
  let slots = 0
  let visibleSlots = 0
  const extras: HTMLElement[] = []
  for (const field of fields) {
    const span = Math.min(count, Number(field.dataset.filterSpan) || 1)
    const used = slots % count
    if (used && used + span > count) slots += count - used
    slots += span
    const extra = slots > 2 * count
    if (extra) extras.push(field)
    field.toggleAttribute('data-filter-folded', extra && !expanded.value)
    if (!extra || expanded.value) visibleSlots = slots
  }
  if (overflow.value.length !== extras.length || extras.some((field, i) => overflow.value[i] !== field)) overflow.value = extras
  const used = visibleSlots % count
  const gap = parseFloat(style.columnGap) || 12
  const cell = (width - gap * (count - 1)) / count
  const remaining = (count - used) * (cell + gap) - gap
  const actions = buttons.value
  const items = Array.from(actions?.children ?? []).filter(item => item.getBoundingClientRect().width)
  const buttonGap = actions ? parseFloat(getComputedStyle(actions).columnGap) || 0 : 0
  const needed = items.reduce((sum, item) => sum + item.getBoundingClientRect().width, 0) + Math.max(0, items.length - 1) * buttonGap
  actionColumn.value = used && remaining >= needed && !chips.value.length && !slotsByName['before-actions'] ? (used + 1) + ' / -1' : '1 / -1'
}
function collapse() { expanded.value = false }
defineExpose({ collapse })
function schedule() { cancelAnimationFrame(frame); frame = requestAnimationFrame(layout) }
function revealInvalid() {
  if (overflow.value.some(field => field.querySelector('[aria-invalid="true"]') || field.matches('[aria-invalid="true"]'))) expanded.value = true
}
watch([expanded, chips], () => nextTick(schedule), { flush: 'post' })
onMounted(() => {
  layout()
  resize = new ResizeObserver(schedule)
  resize.observe(root.value!)
  resize.observe(buttons.value!)
  mutations = new MutationObserver(records => {
    if (records.some(record => record.attributeName === 'aria-invalid')) revealInvalid()
    schedule()
  })
  mutations.observe(root.value!, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-invalid','data-filter-span','data-filter-keys'] })
})
onBeforeUnmount(() => { resize?.disconnect(); mutations?.disconnect(); cancelAnimationFrame(frame) })
</script>

<template>
  <component :is="as" ref="root" :id="layoutId" data-filter-layout class="managed-filter" :class="{ 'managed-filter-surface': !embedded }" :style="{ '--managed-columns': columns, '--managed-range': Math.min(columns, 2) }">
    <slot />
    <div v-if="$slots['before-actions']" class="managed-filter__before-actions">
      <slot name="before-actions" />
    </div>
    <div data-filter-actions class="managed-filter__footer" :style="{ '--managed-actions': actionColumn }">
      <div v-if="chips.length" class="managed-filter__chips" aria-label="已应用筛选">
        <span>已应用</span>
        <button v-for="chip in chips" :key="chip.keys.join(' ')" type="button" :aria-label="'移除筛选条件 ' + chip.label + ' ' + chip.value" @click="emit('remove', chip.keys)">
          {{ chip.label }} · {{ chip.value }} <span aria-hidden="true">×</span>
        </button>
      </div>
      <div ref="buttons" class="managed-filter__buttons">
        <button v-if="hasMore" type="button" class="btn btn-secondary" data-filter-toggle :aria-controls="root?.id" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? '收起筛选' : '展开筛选' }}{{ hiddenApplied ? '（' + hiddenApplied + '）' : '' }}</button>
        <slot name="actions" />
      </div>
    </div>
    <slot name="feedback" />
  </component>
</template>

<style>
html[data-product="leaibot"] .page-content :is([data-filter-layout].managed-filter-surface, .managed-filter-surface:has(> .managed-filter)) {
  --filter-card-radius: 12px;
  padding: var(--space-4, 16px) !important;
  border-radius: var(--filter-card-radius) !important;
  border: 1px solid var(--color-border-subtle);
  background: var(--color-surface);
}

html[data-product="leaibot"] .page-content [data-filter-layout].managed-filter {
  display: grid !important;
  grid-template-columns: repeat(var(--managed-columns), minmax(0,1fr)) !important;
  gap: var(--space-3,12px) !important;
  min-width: 0;
}
html[data-product="leaibot"] .page-content .managed-filter[data-filter-layout] [data-filter-condition][data-filter-span="2"] { grid-column: span var(--managed-range) !important; }
html[data-product="leaibot"] .page-content .managed-filter[data-filter-layout] [data-filter-folded] { display: none !important; }
html[data-product="leaibot"] .page-content .managed-filter[data-filter-layout] > .managed-filter__footer[data-filter-actions] {
  grid-column: var(--managed-actions) !important;
  align-self: end;
  justify-content: flex-end;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  width: 100%;
}
.managed-filter__buttons, .managed-filter__chips { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2,8px); }
.managed-filter__buttons { justify-content: flex-end; margin-inline-start: auto; width: max-content; max-width: 100%; }
.managed-filter__buttons > button { white-space: nowrap; }
.managed-filter__chips { flex: 1 1 auto; font-size: var(--text-sm); color: var(--color-text-secondary); }
html[data-product="leaibot"] .page-content .managed-filter [data-filter-actions] .managed-filter__chips button {
  max-width: 100%; overflow-wrap: anywhere; height: auto !important; min-height: 24px !important; padding: var(--space-half, 2px) var(--space-2, 8px);
  background: var(--color-primary-subtle); color: var(--color-primary); border: 1px solid var(--color-primary-border); cursor: pointer;
}
.managed-filter__before-actions { grid-column: 1 / -1; min-width: 0; }
.managed-filter > [role="alert"], .managed-filter > [data-filter-note] { grid-column: 1 / -1; }
</style>
