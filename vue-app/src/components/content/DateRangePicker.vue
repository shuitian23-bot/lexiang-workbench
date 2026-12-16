<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, type CSSProperties } from 'vue'
import {
  QUICK_DATE_RANGE_OPTIONS,
  buildCalendarMonth,
  monthOffset,
  normalizeDateRange,
  resolveQuickDateRange,
  type CalendarDay,
  type QuickDateRangeKey
} from '@/services/dateRangePicker'

const props = withDefaults(defineProps<{
  start: string
  end: string
  mode?: 'range' | 'single'
  label?: string
  placeholder?: string
}>(), {
  mode: 'range',
  label: '日期范围',
  placeholder: undefined
})

const emit = defineEmits<{
  'update:start': [value: string]
  'update:end': [value: string]
  change: [value: { start: string; end: string; shortcut?: QuickDateRangeKey }]
}>()

const rootRef = ref<HTMLElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const panelStyle = ref<CSSProperties>({})
const open = ref(false)
const selectingStart = ref('')
const today = new Date()
const viewYear = ref(today.getFullYear())
const viewMonth = ref(today.getMonth())
const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const single = computed(() => props.mode === 'single')
let triggerResizeObserver: ResizeObserver | null = null
let triggerVisibilityObserver: IntersectionObserver | null = null

const firstMonth = computed(() => buildCalendarMonth(viewYear.value, viewMonth.value))
const secondMonth = computed(() => {
  const [year, month] = monthOffset(viewYear.value, viewMonth.value, 1)
  return buildCalendarMonth(year, month)
})
const displayValue = computed(() => {
  if (!single.value && !props.start && props.end) return `上线至今 — ${props.end.replace(/-/g, '/')}`
  if (!props.start) return props.placeholder ?? (single.value ? '请选择日期' : '请选择日期范围')
  const start = props.start.replace(/-/g, '/')
  const end = props.end?.replace(/-/g, '/')
  return !single.value && end && end !== start ? `${start} — ${end}` : start
})

function localTodayIso() {
  const value = new Date()
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-')
}

function setViewFrom(value: string) {
  const [year, month] = value.split('-').map(Number)
  if (year && month) {
    viewYear.value = year
    viewMonth.value = month - 1
  }
}

async function openPicker() {
  setViewFrom(props.start || localTodayIso())
  selectingStart.value = ''
  panelStyle.value = { visibility: 'hidden' }
  open.value = true
  await nextTick()

  const panel = panelRef.value
  const trigger = triggerRef.value
  if (!open.value || !panel || !trigger) return

  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  window.addEventListener('keydown', onWindowKeydown, true)
  if (typeof panel.showPopover === 'function') {
    // Keep the calendar in the dialog's focus order while escaping its scroll container.
    panel.showPopover()
    positionPanel()
    window.addEventListener('resize', positionPanel)
    window.addEventListener('scroll', positionPanel, true)
    triggerResizeObserver = new ResizeObserver(() => positionPanel())
    triggerResizeObserver.observe(trigger)
    triggerVisibilityObserver = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting) closePicker(false)
    })
    triggerVisibilityObserver.observe(trigger)
  } else {
    panel.removeAttribute('popover')
    panelStyle.value = {}
  }

  await nextTick()
  panelRef.value?.focus({ preventScroll: true })
}

function closePicker(restoreFocus = true) {
  open.value = false
  selectingStart.value = ''
  panelRef.value?.hidePopover?.()
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  window.removeEventListener('keydown', onWindowKeydown, true)
  window.removeEventListener('resize', positionPanel)
  window.removeEventListener('scroll', positionPanel, true)
  triggerResizeObserver?.disconnect()
  triggerVisibilityObserver?.disconnect()
  triggerResizeObserver = null
  triggerVisibilityObserver = null
  if (restoreFocus) nextTick(() => triggerRef.value?.focus())
}

function positionPanel(event?: Event) {
  const panel = panelRef.value
  const trigger = triggerRef.value
  if (!open.value || !panel || !trigger || event?.target === panel) return

  const rect = trigger.getBoundingClientRect()
  const viewport = document.documentElement
  const margin = 8
  const gap = 4
  const width = panel.offsetWidth
  const desiredHeight = Math.min(680, panel.scrollHeight + panel.offsetHeight - panel.clientHeight)
  const spaceAbove = Math.max(0, rect.top - margin - gap)
  const spaceBelow = Math.max(0, viewport.clientHeight - rect.bottom - margin - gap)
  const placeAbove = spaceBelow < desiredHeight && spaceAbove > spaceBelow
  const maxHeight = Math.min(desiredHeight, placeAbove ? spaceAbove : spaceBelow)

  panelStyle.value = {
    left: `${Math.max(margin, Math.min(rect.left, viewport.clientWidth - width - margin))}px`,
    top: `${placeAbove ? rect.top - gap - maxHeight : rect.bottom + gap}px`,
    maxHeight: `${maxHeight}px`
  }
}

function commitRange(start: string, end: string, shortcut?: QuickDateRangeKey) {
  emit('update:start', start)
  emit('update:end', end)
  emit('change', { start, end, shortcut })
}

function applyShortcut(shortcut: QuickDateRangeKey) {
  const [start, end] = resolveQuickDateRange(shortcut, localTodayIso())
  commitRange(start, end, shortcut)
  closePicker()
}

function selectDay(day: CalendarDay) {
  if (single.value) {
    commitRange(day.date, '')
    closePicker()
    return
  }

  if (!selectingStart.value) {
    selectingStart.value = day.date
    commitRange(day.date, day.date)
    return
  }

  const [start, end] = normalizeDateRange(selectingStart.value, day.date)
  commitRange(start, end)
  closePicker()
}

function shiftView(amount: number) {
  const [year, month] = monthOffset(viewYear.value, viewMonth.value, amount)
  viewYear.value = year
  viewMonth.value = month
}

function isSelected(date: string) {
  return date === props.start || (!single.value && (date === props.end || date === selectingStart.value))
}

function isInRange(date: string) {
  const rangeStart = selectingStart.value || props.start
  const rangeEnd = selectingStart.value ? selectingStart.value : props.end
  if (!rangeStart || !rangeEnd) return false
  const [start, end] = normalizeDateRange(rangeStart, rangeEnd)
  return date > start && date < end
}

function onDocumentPointerDown(event: PointerEvent) {
  if (open.value && rootRef.value && !rootRef.value.contains(event.target as Node)) closePicker(false)
}

function onWindowKeydown(event: KeyboardEvent) {
  // Handle the inner picker before a document-level dialog focus handler sees Escape.
  if (event.key !== 'Escape' || !open.value || !(event.target instanceof Node)
    || !rootRef.value?.contains(event.target)) return
  event.preventDefault()
  event.stopPropagation()
  closePicker()
}

onDeactivated(() => closePicker(false))
onBeforeUnmount(() => closePicker(false))
</script>

<template>
  <div ref="rootRef" class="date-range-picker">
    <button
      ref="triggerRef"
      class="date-range-trigger"
      type="button"
      :aria-label="label"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click="open ? closePicker() : openPicker()"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 2v3M17 2v3M3.5 9h17M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /></svg>
      <span :class="{ placeholder: !start }">{{ displayValue }}</span>
      <svg class="date-range-chevron" aria-hidden="true" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4" /></svg>
    </button>

    <section
      v-if="open"
      ref="panelRef"
      class="date-range-panel"
      :class="{ 'date-range-panel--single': single }"
      :style="panelStyle"
      popover="manual"
      role="dialog"
      aria-modal="false"
      :aria-label="`${label}选择器`"
      tabindex="-1"
      data-dialog-escape-boundary
      @keydown.esc.capture.stop.prevent="closePicker()"
    >
      <div class="date-range-layout">
        <button class="date-range-close" type="button" aria-label="关闭日期选择器" @click="closePicker()">×</button>
        <nav v-if="!single" class="date-range-shortcuts" aria-label="快捷时间范围">
          <button v-for="shortcut in QUICK_DATE_RANGE_OPTIONS" :key="shortcut.key" type="button" @click="applyShortcut(shortcut.key)">{{ shortcut.label }}</button>
        </nav>

        <div class="date-range-calendar" aria-label="第一个月日历">
          <header>
            <button type="button" aria-label="上一个月" @click="shiftView(-1)">‹‹</button>
            <strong>{{ firstMonth.label }}</strong>
            <button v-if="single" type="button" aria-label="下一个月" @click="shiftView(1)">››</button>
            <span v-else aria-hidden="true"></span>
          </header>
          <div class="date-range-weekdays" aria-hidden="true"><span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span></div>
          <div class="date-range-days">
            <button
              v-for="day in firstMonth.days"
              :key="day.date"
              type="button"
              :class="{ muted: !day.inMonth, selected: isSelected(day.date), 'in-range': isInRange(day.date) }"
              :aria-label="day.date"
              :aria-pressed="isSelected(day.date)"
              @click="selectDay(day)"
            >{{ day.day }}</button>
          </div>
        </div>

        <div v-if="!single" class="date-range-calendar" aria-label="第二个月日历">
          <header>
            <span aria-hidden="true"></span>
            <strong>{{ secondMonth.label }}</strong>
            <button type="button" aria-label="下一个月" @click="shiftView(1)">››</button>
          </header>
          <div class="date-range-weekdays" aria-hidden="true"><span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span></div>
          <div class="date-range-days">
            <button
              v-for="day in secondMonth.days"
              :key="day.date"
              type="button"
              :class="{ muted: !day.inMonth, selected: isSelected(day.date), 'in-range': isInRange(day.date) }"
              :aria-label="day.date"
              :aria-pressed="isSelected(day.date)"
              @click="selectDay(day)"
            >{{ day.day }}</button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.date-range-picker { position: relative; min-width: 0; }
.date-range-trigger { display: grid; width: 100%; min-width: 0; height: var(--control-height-md, 36px); grid-template-columns: 18px minmax(0, 1fr) 16px; align-items: center; gap: var(--space-2, 8px); padding: 0 var(--space-3, 12px); border: 1px solid var(--color-border); border-radius: var(--radius-filter-control, 8px); background: var(--color-surface); color: var(--color-text); font: inherit; text-align: left; cursor: pointer; }
.date-range-trigger:hover { border-color: color-mix(in srgb, var(--color-primary) 48%, var(--color-border)); }
.date-range-trigger:focus-visible { border-color: var(--color-primary); outline: 2px solid var(--color-primary-subtle); outline-offset: 1px; }
.date-range-trigger svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.6; color: var(--color-text-tertiary); }
.date-range-trigger span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.date-range-trigger .placeholder { color: var(--color-text-tertiary); }
.date-range-trigger .date-range-chevron { width: 16px; height: 16px; }
.date-range-panel { position: fixed; z-index: var(--z-popover, 1000); inset: auto; box-sizing: border-box; width: min(680px, calc(100vw - 16px)); max-height: min(680px, calc(100dvh - 16px)); margin: 0; padding: 0; overflow: auto; overscroll-behavior: contain; container-type: inline-size; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface); color: var(--color-text); box-shadow: var(--shadow-popover, var(--shadow-lg)); outline: none; }
.date-range-panel:not([popover]) { position: absolute; inset: calc(100% + var(--space-2, 8px)) auto auto 0; width: min(680px, 100%); }
.date-range-panel--single { width: min(304px, calc(100vw - 16px)); }
.date-range-layout { position: relative; display: grid; grid-template-columns: 96px minmax(0, 1fr) minmax(0, 1fr); }
.date-range-panel--single .date-range-layout { grid-template-columns: minmax(0, 1fr); }
.date-range-close { position: absolute; z-index: 1; top: 6px; right: 6px; display: none; width: 28px; height: 28px; place-items: center; border: 0; border-radius: 9999px; background: transparent; color: var(--color-text-secondary); cursor: pointer; }
.date-range-shortcuts { display: grid; align-content: start; padding: var(--space-3, 12px) 0; border-right: 1px solid var(--color-border-subtle); background: var(--color-bg-muted); }
.date-range-shortcuts button { min-height: 34px; padding: 0 var(--space-3, 12px); border: 0; background: transparent; color: var(--color-text-secondary); font: inherit; text-align: left; cursor: pointer; }
.date-range-shortcuts button:hover, .date-range-shortcuts button:focus-visible { background: var(--color-primary-subtle); color: var(--color-primary); outline: none; }
.date-range-calendar { min-width: 0; padding: var(--space-3, 12px); }
.date-range-calendar + .date-range-calendar { border-left: 1px solid var(--color-border-subtle); }
.date-range-calendar header { display: grid; height: 34px; grid-template-columns: 32px minmax(0, 1fr) 32px; align-items: center; text-align: center; }
.date-range-calendar header strong { color: var(--color-text-secondary); font-size: var(--text-sm, 13px); font-weight: 500; }
.date-range-calendar header button { width: 32px; height: 30px; border: 0; border-radius: var(--radius-sm, 6px); background: transparent; color: var(--color-text-secondary); font: inherit; cursor: pointer; }
.date-range-calendar header button:hover, .date-range-calendar header button:focus-visible { background: var(--color-primary-subtle); color: var(--color-primary); outline: none; }
.date-range-weekdays, .date-range-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.date-range-weekdays span { display: grid; height: 30px; place-items: center; color: var(--color-text-tertiary); font-size: var(--text-xs, 12px); }
.date-range-days button { position: relative; height: 32px; padding: 0; border: 0; background: transparent; color: var(--color-text-secondary); font: inherit; font-size: var(--text-xs, 12px); cursor: pointer; }
.date-range-days button::before { position: absolute; z-index: -1; inset: 2px; border-radius: var(--radius-sm, 6px); content: ''; }
.date-range-days button:hover::before, .date-range-days button:focus-visible::before { background: var(--color-primary-subtle); }
.date-range-days button:focus-visible { z-index: 1; border-radius: var(--radius-sm, 6px); outline: 2px solid var(--color-text); outline-offset: -2px; }
.date-range-days button.muted { color: var(--color-text-disabled); }
.date-range-days button.in-range { background: var(--color-primary-subtle); color: var(--color-primary); }
.date-range-days button.selected { border-radius: var(--radius-sm, 6px); background: var(--color-primary); color: var(--color-on-primary); font-weight: 600; }
@container (max-width: 619px) {
  .date-range-layout { grid-template-columns: minmax(0, 1fr); }
  .date-range-panel:not(.date-range-panel--single) .date-range-close { display: grid; }
  .date-range-shortcuts { display: flex; flex-wrap: wrap; padding: var(--space-2, 8px) var(--space-9, 36px) var(--space-2, 8px) var(--space-2, 8px); border-right: 0; border-bottom: 1px solid var(--color-border-subtle); }
  .date-range-shortcuts button { flex: 1 1 88px; text-align: center; }
  .date-range-calendar + .date-range-calendar { border-top: 1px solid var(--color-border-subtle); border-left: 0; }
}
</style>
