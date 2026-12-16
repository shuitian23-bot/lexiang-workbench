import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const moduleUrl = new URL('../src/services/dateRangePicker.ts', import.meta.url)

async function loadDateRangeModule() {
  const source = await readFile(moduleUrl, 'utf8').catch(() => 'export default {}')
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`)
}

test('date range shortcuts resolve to inclusive business ranges', async () => {
  const { resolveQuickDateRange } = await loadDateRangeModule()
  assert.equal(typeof resolveQuickDateRange, 'function')

  const cases = [
    ['today', ['2026-12-04', '2026-12-04']],
    ['yesterday', ['2026-12-03', '2026-12-03']],
    ['thisWeek', ['2026-11-30', '2026-12-06']],
    ['thisMonth', ['2026-12-01', '2026-12-31']],
    ['thisYear', ['2026-01-01', '2026-12-31']],
    ['last7Days', ['2026-11-28', '2026-12-04']],
    ['last30Days', ['2026-11-05', '2026-12-04']],
    ['last90Days', ['2026-09-06', '2026-12-04']]
  ]

  for (const [shortcut, expected] of cases) {
    assert.deepEqual(resolveQuickDateRange(shortcut, '2026-12-04'), expected)
  }
})

test('calendar month uses Monday-first six-week grids for dual-month range selection', async () => {
  const { buildCalendarMonth } = await loadDateRangeModule()
  assert.equal(typeof buildCalendarMonth, 'function')

  const december = buildCalendarMonth(2026, 11)
  assert.equal(december.label, '2026 年 12 月')
  assert.equal(december.days.length, 42)
  assert.deepEqual(december.days[0], { date: '2026-11-30', day: 30, inMonth: false })
  assert.deepEqual(december.days[1], { date: '2026-12-01', day: 1, inMonth: true })
  assert.deepEqual(december.days[41], { date: '2027-01-10', day: 10, inMonth: false })
})

test('manual range selection normalizes reversed endpoints', async () => {
  const { normalizeDateRange } = await loadDateRangeModule()
  assert.equal(typeof normalizeDateRange, 'function')
  assert.deepEqual(normalizeDateRange('2026-12-18', '2026-12-04'), ['2026-12-04', '2026-12-18'])
  assert.deepEqual(normalizeDateRange('2026-12-04', '2026-12-18'), ['2026-12-04', '2026-12-18'])
})

test('picker keeps both months navigable in narrow content and restores focus when closed', async () => {
  const picker = await readFile(new URL('../src/components/content/DateRangePicker.vue', import.meta.url), 'utf8')

  assert.match(picker, /ref="triggerRef"/)
  assert.match(picker, /function closePicker\(restoreFocus = true\)/)
  assert.match(picker, /triggerRef\.value\?\.focus\(\)/)
  assert.match(picker, /@keydown\.esc\.capture\.stop\.prevent="closePicker\(\)"/)
  assert.match(picker, /data-dialog-escape-boundary/)
  assert.match(picker, /aria-label="下一个月"/)
  assert.doesNotMatch(picker, /date-range-calendar:nth-of-type\(2\)\s*\{\s*display:\s*none/)
  assert.match(picker, /@container[^}]*max-width:/s)
})

test('a nested date picker handles Escape before the outer dialog for its own focused controls', async () => {
  const picker = await readFile(new URL('../src/components/content/DateRangePicker.vue', import.meta.url), 'utf8')

  assert.match(picker, /window\.addEventListener\('keydown', onWindowKeydown, true\)/)
  assert.match(picker, /rootRef\.value\?\.contains\(event\.target\)/)
  assert.match(picker, /event\.stopPropagation\(\)\s+closePicker\(\)/)
})
