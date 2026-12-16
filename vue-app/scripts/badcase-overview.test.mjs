import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import {
  BADCASE_PRIORITY_ORDER, BADCASE_URGENCY, getBadcasePmGroups, getBadcaseUrgency, summarizeBadcases
} from '../src/domain/badcaseOverview.ts'

function badcase(id, status, priority, creatorNames = []) {
  return { id, status, priority, creatorNames }
}

test('emits neutral urgency for missing or unknown priorities and a fixed display order', () => {
  assert.deepEqual(BADCASE_PRIORITY_ORDER, ['p00', 'p0', 'p1', 'p2', 'p3', ''])
  assert.deepEqual(BADCASE_PRIORITY_ORDER.map(getBadcaseUrgency), [
    { label: 'P00 最高紧急', tone: 'danger' },
    { label: 'P0 紧急', tone: 'danger' },
    { label: 'P1 高', tone: 'warning' },
    { label: 'P2 中', tone: 'info' },
    { label: 'P3 低', tone: 'neutral' },
    { label: '未定级', tone: 'neutral' }
  ])
  for (const priority of [undefined, null, 'unknown', 'toString']) {
    assert.deepEqual(getBadcaseUrgency(priority), BADCASE_URGENCY[''])
  }
})

test('separates an empty denominator, an observed 0%, and an observed 100% resolution', () => {
  const empty = summarizeBadcases([])
  assert.equal(empty.total, 0)
  assert.equal(empty.resolutionRate, null)
  assert.deepEqual(empty.pmRows, [])
  assert.equal(empty.urgentOpen, 0)
  assert.ok(empty.priorities.every(priority => priority.total === 0 && priority.open === 0))
  const unresolved = summarizeBadcases([badcase('new', 'pending', 'p0')])
  assert.equal(unresolved.resolutionRate, 0)
  assert.equal(unresolved.pmRows[0].resolutionRate, 0)
  const closed = summarizeBadcases([badcase('done', 'resolved', 'p00', ['creator'])])
  assert.equal(closed.resolutionRate, 1)
  assert.equal(closed.urgentOpen, 0)
  assert.equal(closed.pmRows[0].highestOpenPriority, null)
})

test('deduplicates shared cases globally, counts once per creator, and retains unassigned records', () => {
  assert.deepEqual(getBadcasePmGroups([' Alice ', 'ALICE', ' ', 'bob', 'Bob']), [
    { id: 'pm:alice', name: 'Alice' },
    { id: 'pm:bob', name: 'bob' }
  ])
  assert.deepEqual(getBadcasePmGroups([]), [{ id: 'unassigned', name: '未匹配创建者' }])
  const shared = badcase('shared', 'processing', 'p0', [' Alice ', 'ALICE', 'bob'])
  const latest = Object.freeze([
    shared,
    badcase('shared', 'resolved', 'p1', ['ignored-duplicate']),
    badcase('complete', 'resolved', 'p00', ['alice']),
    badcase('unassigned', 'unknown-status', 'unknown-priority', [' ']),
    badcase('low', 'pending', 'p3', ['bob']),
    badcase('highest', 'processing', 'p00', ['carol'])
  ])
  const result = summarizeBadcases(latest)
  assert.deepEqual(
    [result.total, result.pending, result.processing, result.resolved, result.resolutionRate, result.urgentOpen],
    [5, 2, 2, 1, 0.2, 2]
  )
  assert.deepEqual(result.priorities, [
    { priority: 'p00', total: 2, pending: 0, processing: 1, resolved: 1, open: 1 },
    { priority: 'p0', total: 1, pending: 0, processing: 1, resolved: 0, open: 1 },
    { priority: 'p1', total: 0, pending: 0, processing: 0, resolved: 0, open: 0 },
    { priority: 'p2', total: 0, pending: 0, processing: 0, resolved: 0, open: 0 },
    { priority: 'p3', total: 1, pending: 1, processing: 0, resolved: 0, open: 1 },
    { priority: '', total: 1, pending: 1, processing: 0, resolved: 0, open: 1 }
  ])
  assert.deepEqual(result.pmRows.map(row => [row.id, row.total, row.highestOpenPriority]), [
    ['pm:carol', 1, 'p00'], ['pm:bob', 2, 'p0'], ['pm:alice', 2, 'p0'], ['unassigned', 1, '']
  ])
  assert.deepEqual(result.pmRows[2], {
    id: 'pm:alice', name: 'Alice', total: 2, pending: 0, processing: 1, resolved: 1,
    resolutionRate: 0.5, urgentOpen: 1, highestOpenPriority: 'p0'
  })
})

test('sorts owners with the same urgency by pending count, processing count, then name', () => {
  const { pmRows } = summarizeBadcases([
    badcase('1', 'processing', 'p1', ['Zane']),
    badcase('2', 'processing', 'p1', ['Bea']),
    badcase('3', 'processing', 'p3', ['Bea']),
    badcase('4', 'processing', 'p1', ['Abe']),
    badcase('5', 'processing', 'p3', ['Abe']),
    badcase('6', 'pending', 'p1', ['Pam']),
    badcase('7', 'resolved', 'p00', ['Closed']),
    badcase('8', 'pending', '', ['Unrated'])
  ])
  assert.deepEqual(pmRows.map(group => group.name), ['Pam', 'Abe', 'Bea', 'Zane', 'Unrated', 'Closed'])
})

test('counts open P00, P0 and P1 while preserving resolved and total denominators for each priority', () => {
  const result = summarizeBadcases([
    badcase('p00-open', 'pending', 'p00'),
    badcase('p0-open', 'processing', 'p0'),
    badcase('p1-open', 'pending', 'p1'),
    badcase('p1-closed', 'resolved', 'p1'),
    badcase('p2-open', 'pending', 'p2'),
    badcase('p2-closed', 'resolved', 'p2')
  ])
  assert.equal(result.urgentOpen, 3)
  assert.equal(result.resolutionRate, 1 / 3)
  assert.deepEqual(result.priorities.filter(row => row.total > 0).map(row => [row.priority, row.resolved, row.total]), [
    ['p00', 0, 1], ['p0', 0, 1], ['p1', 1, 2], ['p2', 1, 2]
  ])
})

test('initial demo operations case counts as an urgent P1 without contacting the live API', async t => {
  const host = createHttpServer()
  const vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'error',
    server: { middlewareMode: true, hmr: { server: host } },
    appType: 'custom'
  })
  t.after(async () => { await vite.close(); host.close() })
  t.mock.method(globalThis, 'fetch', () => assert.fail('Isolated demo must not call the live API'))
  const beforeWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    location: { pathname: '/admin-vue/poc/workbench/agent/usage-dashboard' },
    localStorage: { getItem: () => null }
  } })
  t.after(() => {
    if (beforeWindow) Object.defineProperty(globalThis, 'window', beforeWindow)
    else delete globalThis.window
  })

  const { loadResultContacts } = await vite.ssrLoadModule('/src/services/resultContacts.ts')
  const records = await loadResultContacts()
  const ops = records.find(record => record.id === 'sample:operations-overview')
  assert.deepEqual([ops?.status, ops?.priority], ['pending', 'p1'])
  const result = summarizeBadcases(records)
  assert.equal(result.urgentOpen, 1)
  assert.equal(result.priorities.find(row => row.priority === 'p1').open, 1)
  assert.equal(result.priorities.find(row => row.priority === 'p2').open, 3)
  assert.equal(result.priorities.find(row => row.priority === '').total, 0)
  assert.equal(result.pmRows.find(group => group.id === 'pm:aigy2').highestOpenPriority, 'p1')
})
