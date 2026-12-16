import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('isolated workbench saves a result contact and reads it in the dashboard without an API request', async t => {
  const host = createHttpServer()
  const vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'error',
    server: { middlewareMode: true, hmr: { server: host } },
    appType: 'custom'
  })
  t.after(async () => { await vite.close(); host.close() })
  const saved = new Map()
  const updates = []
  t.mock.method(globalThis, 'fetch', () => assert.fail('Demo contacts must not request a business API'))
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    location: { pathname: '/admin-vue/poc/workbench/portal/home' },
    localStorage: {
      getItem: key => saved.get(key) ?? null,
      setItem: (key, value) => saved.set(key, value)
    },
    dispatchEvent(event) { updates.push(event) }
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else delete globalThis.window
  })

  const service = await vite.ssrLoadModule('/src/services/resultContacts.ts')
  const target = {
    resultKey: 'first-report', sourceLabel: '运营总览', skillNames: ['运营总览查询'],
    calledAt: '2026-12-02T02:25:40.000Z'
  }
  const recipients = await service.loadResultContactRecipient(target)
  assert.deepEqual(recipients, { creatorNames: ['wangxt8'], record: null })
  const examples = await service.loadResultContacts()
  const [example] = examples
  assert.equal(example?.isExample, true)
  assert.equal(example.status, 'processing')
  assert.equal(example.priority, 'p2')
  assert.equal(example.prioritySource, 'system')
  assert.deepEqual(example.skillNames, ['质量分析查询'])
  assert.deepEqual(examples.map(record => [record.id, record.status]), [
    ['sample:quality-analysis', 'processing'],
    ['sample:operations-overview', 'pending'],
    ['sample:skill-usage', 'processing'],
    ['sample:employee-certification', 'resolved'],
    ['sample:knowledge-search', 'pending']
  ])
  assert.ok(examples.every(record => record.isExample && record.canManage && !Object.hasOwn(record, 'query')))
  assert.equal(new Set(examples.map(record => record.category)).size, 5)
  const knowledge = examples.find(record => record.id === 'sample:knowledge-search')
  assert.deepEqual([knowledge.priority, knowledge.suggestedPriority, knowledge.prioritySource, knowledge.canEditPriority],
    ['p2', 'p2', 'system', true])
  const exampleDetail = await service.getResultContact(example.id)
  assert.ok(exampleDetail.query && exampleDetail.response && exampleDetail.rootCause && exampleDetail.resolution)
  assert.equal(Object.hasOwn(example, 'query'), false)
  assert.equal(saved.size, 0, 'Opening the demo should not write to browser storage')
  const note = await service.submitResultContact(target, {
    category: 'incomplete',
    message: '  建议补充数据口径。  ',
    expectedOutcome: '  展示去重规则。  ',
    query: '怎么统计活跃人数？',
    response: 'AI 回复示例'
  }, recipients.creatorNames)
  assert.deepEqual(note.creatorNames, ['wangxt8'])
  assert.equal(note.senderName, 'sunyf11')
  assert.equal(note.message, '建议补充数据口径。')
  assert.equal(note.category, 'incomplete')
  assert.equal(note.expectedOutcome, '展示去重规则。')
  assert.equal(note.status, 'pending')
  assert.deepEqual([note.priority, note.suggestedPriority, note.prioritySource], ['p2', 'p2', 'system'])
  assert.deepEqual(note.skillNames, ['运营总览查询'])
  assert.equal(note.calledAt, '2026-12-02T02:25:40.000Z')
  assert.equal(Object.hasOwn(note, 'query'), false)
  assert.equal(updates[0].type, service.RESULT_CONTACTS_UPDATED)
  assert.deepEqual(updates[0].detail, note)
  assert.deepEqual(await service.loadResultContacts(), [note, ...examples])
  assert.deepEqual((await service.loadResultContactRecipient(target)).record, note)
  assert.deepEqual(await service.submitResultContact(target, { category: 'other', message: '重复提交' }, recipients.creatorNames), note)
  await assert.rejects(service.submitResultContact({ ...target, resultKey: 'unknown' }, { category: 'invalid', message: '无效' }, recipients.creatorNames),
    error => error.status === 400)
  const detail = await service.getResultContact(note.id)
  assert.equal(detail.query, '怎么统计活跃人数？')
  assert.equal(detail.response, 'AI 回复示例')
  assert.deepEqual(detail.adminNames, ['zhangrui32', 'fuzh2'])
  const handling = { status: 'resolved', rootCause: ' 统计范围 ', priority: 'p2', resolution: ' 已调整 ', expectedUpdatedAt: null }
  const updated = await service.updateResultContact(note.id, handling)
  assert.equal(updated.status, 'resolved')
  assert.equal(updated.rootCause, '统计范围')
  assert.equal(updated.resolution, '已调整')
  assert.equal((await service.loadResultContacts())[0].status, 'resolved')
  assert.equal((await service.getResultContact(note.id)).query, detail.query)
  await assert.rejects(service.updateResultContact(note.id, handling), error => error.status === 409)
  const exampleUpdate = await service.updateResultContact(example.id, { ...handling, expectedUpdatedAt: example.updatedAt })
  assert.equal(exampleUpdate.isExample, true)
  assert.equal(exampleUpdate.status, 'resolved')
  assert.deepEqual((await service.loadResultContacts()).filter(record => record.isExample),
    [exampleUpdate, ...examples.slice(1)])
  const editedExample = await service.getResultContact(example.id)
  assert.equal(editedExample.resolution, '已调整')
  const manual = await service.updateResultContact(knowledge.id, {
    ...handling, status: 'pending', priority: 'p0', expectedUpdatedAt: knowledge.updatedAt
  })
  assert.deepEqual([manual.priority, manual.suggestedPriority, manual.prioritySource], ['p0', 'p2', 'manual'])
  const keepGrade = await service.updateResultContact(manual.id, {
    ...handling, priority: undefined, expectedUpdatedAt: manual.updatedAt
  })
  assert.equal(keepGrade.priority, 'p0')
  const restored = await service.updateResultContact(manual.id, { ...handling, priority: '', expectedUpdatedAt: keepGrade.updatedAt })
  assert.deepEqual([restored.priority, restored.suggestedPriority, restored.prioritySource], ['p2', 'p2', 'system'])
  const savedKey = [...saved.keys()][0]
  const oldRecord = {
    id: 'demo:old-report', sourceLabel: '历史反馈', createdAt: note.createdAt,
    senderName: '演示账号', creatorNames: ['示例创建者'], message: '历史留言'
  }
  // A browser with a saved copy of the original sample receives the new samples
  // without losing local edits or creating a duplicate.
  saved.set(savedKey, JSON.stringify([note, oldRecord, editedExample]))
  const current = await service.loadResultContacts()
  const legacy = current[1]
  assert.deepEqual(current.filter(record => record.isExample), [exampleUpdate, ...examples.slice(1)])
  assert.equal(service.resultContactCategoryLabel(legacy.category), '未分类')
  assert.equal(legacy.senderName, 'sunyf11')
  assert.deepEqual(legacy.creatorNames, ['wangxt8'])
  assert.deepEqual(legacy.skillNames, [])
  assert.equal(legacy.calledAt, null)
  assert.equal(legacy.status, 'pending')
  assert.equal(legacy.prioritySource, null)
  assert.equal((await service.getResultContact(legacy.id)).query, '')
  assert.equal(saved.size, 1)
  assert.ok([...saved.keys()].every(key => key.startsWith('leaibot-poc-demo:')))
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})
