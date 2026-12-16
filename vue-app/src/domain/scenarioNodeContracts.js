import { getScenarioPredecessorIds, resolveScenarioChain } from './scenarioSkillPackages.js'

/**
 * @typedef {{ id: string, name?: string, skillId?: string, task?: string, fixedRequirements?: string, expectedOutput?: string, inputDescription?: string, predecessorId?: string|null, predecessorIds?: string[], kind?: string }} ContractStep
 * @typedef {{ kind: 'run'|'upstream', nodeId?: string, name: string, description: string, conditional?: boolean }} ScenarioNodeInput
 */

const text = value => typeof value === 'string' ? value : ''

/** Resolve legacy records without rewriting their published snapshots. @param {ContractStep} step */
export function getScenarioNodeContract(step) {
  return {
    task: text(step.task),
    fixedRequirements: text(step.fixedRequirements),
    expectedOutput: text(step.expectedOutput)
  }
}

/**
 * Describe only connected ancestors; positions never imply a data dependency.
 * Incomplete canvas drafts remain inspectable. Invalid cycles expose no upstream data.
 * @param {ContractStep[]} steps
 * @param {string} stepId
 * @returns {ScenarioNodeInput[]}
 */
export function getScenarioNodeInputs(steps, stepId) {
  const target = steps.find(step => step.id === stepId)
  if (!target) return []
  const byId = new Map(steps.map(step => [step.id, step]))
  const visiting = new Set()
  const ancestors = new Set()
  let cycle = false
  const visit = step => {
    if (visiting.has(step.id)) { cycle = true; return }
    if (ancestors.has(step.id)) return
    visiting.add(step.id)
    for (const id of getScenarioPredecessorIds(steps, step)) {
      const previous = byId.get(id)
      if (previous) visit(previous)
    }
    visiting.delete(step.id)
    ancestors.add(step.id)
  }
  visit(target)
  ancestors.delete(target.id)
  if (cycle) ancestors.clear()
  const ordered = []
  while (ancestors.size) {
    const next = steps.find(step => ancestors.has(step.id)
      && getScenarioPredecessorIds(steps, step).every(id => !ancestors.has(id)))
    if (!next) break
    ordered.push(next)
    ancestors.delete(next.id)
  }
  return [
    { kind: 'run', name: '本次运行输入', description: text(target.inputDescription) || '本次任务提供的目标、对象和筛选条件，运行时填写。' },
    ...ordered.map(step => ({
      kind: /** @type {'upstream'} */ ('upstream'),
      nodeId: step.id,
      name: step.name || step.skillId || step.id,
      description: text(step.expectedOutput).trim() || '上游尚未声明预期输出。',
      conditional: step.kind === 'conditional'
    }))
  ]
}

/** Resolve the actual configured input used when the optional trial request is blank.
 * @param {{name?:string,description?:string,targetAudience?:string,steps?:import('./scenarioSkillPackages.js').PinnedScenarioStep[]}} draft
 * @returns {string}
 */
export function getScenarioConfiguredInput(draft) {
  const ordered = resolveScenarioChain(draft?.steps || []).steps
  return [
    `场景：${text(draft?.name).trim() || '当前场景'}`,
    text(draft?.description).trim() && `使用场景：${text(draft.description).trim()}`,
    text(draft?.targetAudience).trim() && `目标人群：${text(draft.targetAudience).trim()}`,
    ...ordered.map((step, index) => {
      const contract = getScenarioNodeContract(step)
      return [
        `节点 ${index + 1}：${step.name || step.skillId}（${step.pinnedVersion}）`,
        contract.task.trim() && `任务：${contract.task}`,
        contract.fixedRequirements.trim() && `固定要求：${contract.fixedRequirements}`,
        contract.expectedOutput.trim() && `预期输出：${contract.expectedOutput}`,
        text(step.condition).trim() && `判断条件：${step.condition}`
      ].filter(Boolean).join('\n')
    })
  ].filter(Boolean).join('\n')
}
