import { getScenarioGraphEdges, getScenarioPredecessorIds, resolveScenarioChain } from './scenarioSkillPackages.js'

/**
 * Derive display labels from real connections without changing saved steps or execution order.
 * @param {Parameters<typeof resolveScenarioChain>[0]} steps
 * @returns {Record<string, string>}
 */
export function getScenarioNodeNumbers(steps) {
  const ordered = resolveScenarioChain(steps).steps
  const successors = new Map(ordered.map(step => [step.id, []]))
  for (const edge of getScenarioGraphEdges(ordered)) {
    successors.get(edge.sourceId)?.push(edge.targetId)
  }
  const numbers = new Map()
  let mainNumber = 0
  for (const step of ordered) {
    if (numbers.has(step.id)) continue
    const predecessors = getScenarioPredecessorIds(ordered, step)
    const parentNumber = predecessors.length === 1 ? numbers.get(predecessors[0]) : undefined
    const siblings = successors.get(predecessors[0]) || []
    if (parentNumber && (siblings.length > 1 || parentNumber.includes('.'))) {
      numbers.set(step.id, `${parentNumber}.${siblings.indexOf(step.id) + 1}`)
    } else {
      numbers.set(step.id, String(++mainNumber))
    }
  }
  return Object.fromEntries(numbers)
}
