import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveScenarioChain } from '../src/domain/scenarioSkillPackages.js'

const presentation = await import('../src/domain/scenarioGraphPresentation.js').catch(error => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
  return {}
})
function numbers(steps) {
  assert.equal(typeof presentation.getScenarioNodeNumbers, 'function', 'the shared display numbering helper must be available')
  return presentation.getScenarioNodeNumbers(steps)
}
const step = (id, predecessorIds, extra = {}) => ({
  id, skillId: `skill-${id}`, name: `节点${id}`, menu: '经营分析',
  pinnedVersion: 'v1.0.0', currentPublishedVersion: 'v1.0.0', kind: 'required', required: true,
  dependencyState: 'available', permissions: { menu: [], skill: [], data: [], action: [] },
  ...(predecessorIds === undefined ? {} : { predecessorIds }), ...extra
})

test('implicit, legacy and explicit single chains keep consecutive main numbers', () => {
  const implicit = [step('a'), step('b'), step('c')]
  const legacy = implicit.map((node, index) => ({ ...node, predecessorId: index ? implicit[index - 1].id : null }))
  const explicit = [step('a', []), step('b', ['a']), step('c', ['b'])]
  for (const steps of [implicit, legacy, explicit]) {
    assert.deepEqual(numbers(steps), { a: '1', b: '2', c: '3' })
  }
})

test('a fork with multiple endpoints numbers only the actual nodes', () => {
  assert.deepEqual(numbers([step('a', []), step('b', ['a']), step('c', ['a'])]), {
    a: '1', b: '1.1', c: '1.2'
  })
})

test('conditional branches retain their place without interpreting their conditions', () => {
  const steps = [step('a', []), step('b', ['a'], { kind: 'conditional', required: false, condition: '销售额低于目标' }), step('c', ['a'])]
  assert.deepEqual(numbers(steps), { a: '1', b: '1.1', c: '1.2' })
  steps[1].condition = '销售额达到目标'
  assert.deepEqual(numbers(steps), { a: '1', b: '1.1', c: '1.2' })
})

test('a branch continuation extends its parent number even with one successor', () => {
  assert.deepEqual(numbers([step('a', []), step('b', ['a']), step('c', ['a']), step('d', ['b']), step('e', ['d'])]), {
    a: '1', b: '1.1', c: '1.2', d: '1.1.1', e: '1.1.1.1'
  })
})

test('a nested fork uses each actual child index within its parent branch', () => {
  assert.deepEqual(numbers([step('a', []), step('b', ['a']), step('c', ['a']), step('d', ['b']), step('e', ['b'])]), {
    a: '1', b: '1.1', c: '1.2', d: '1.1.1', e: '1.1.2'
  })
})

test('a real join receives one new main number and resumes a single chain', () => {
  assert.deepEqual(numbers([step('a', []), step('b', ['a']), step('c', ['a']), step('d', ['b', 'c']), step('e', ['d'])]), {
    a: '1', b: '1.1', c: '1.2', d: '2', e: '3'
  })
})

test('unsorted graph inputs follow topology while ready siblings keep supplied array order', () => {
  const steps = [step('d', ['b', 'c']), step('c', ['a']), step('a', []), step('b', ['a']), step('e', ['d'])]
  assert.deepEqual(numbers(steps), { a: '1', c: '1.1', b: '1.2', d: '2', e: '3' })
})

test('a direct edge to a later join keeps numbering identical before and after topological ordering', () => {
  const steps = [step('a', []), step('j', ['a', 'b']), step('b', ['a'])]
  const ordered = resolveScenarioChain(steps)
  assert.equal(ordered.ok, true)
  assert.deepEqual(numbers(steps), { a: '1', b: '1.1', j: '2' })
  assert.deepEqual(numbers(ordered.steps), { a: '1', b: '1.1', j: '2' })
})

test('canvas position changes do not affect numbers or mutate saved steps', () => {
  const steps = [step('a', [], { position: { x: 900, y: 900 } }), step('b', ['a'], { position: { x: 0, y: 800 } }), step('c', ['a'], { position: { x: 400, y: 0 } })]
  const before = structuredClone(steps)
  const first = numbers(steps)
  assert.deepEqual(first, { a: '1', b: '1.1', c: '1.2' })
  assert.deepEqual(steps, before)
  const moved = steps.map((node, index) => ({ ...node, position: { x: index * 400, y: 1000 - index * 400 } }))
  assert.deepEqual(numbers(moved), { a: '1', b: '1.1', c: '1.2' })
})
