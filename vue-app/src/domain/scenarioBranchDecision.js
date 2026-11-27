/**
 * Branch decisions route existing Skill edges; they are not executable Skills.
 * Conditions remain text in this POC. Explicit mock match keys select which
 * conditions matched; the configured mode selects the first or all matches.
 * @typedef {{targetId:string,condition:string,isDefault?:boolean}} ScenarioDecisionBranch
 * @typedef {{mode:'first-match'|'all-match',unknownHandling?:'ask'|'default'|'fail',position?:{x:number,y:number},branches:ScenarioDecisionBranch[]}} ScenarioBranchDecision
 * @typedef {import('./scenarioSkillPackages.js').PinnedScenarioStep} ScenarioStep
 */

export const getScenarioBranchKey = (sourceId, targetId) => JSON.stringify([sourceId, targetId])

/** @param {ScenarioBranchDecision|undefined} decision @returns {ScenarioBranchDecision|undefined} */
export function cloneScenarioBranchDecision(decision) {
  return decision === undefined ? undefined : JSON.parse(JSON.stringify(decision))
}

function predecessors(steps, step) {
  if (step.predecessorIds !== undefined) return Array.isArray(step.predecessorIds) ? step.predecessorIds : []
  if (step.predecessorId !== undefined) return typeof step.predecessorId === 'string' && step.predecessorId ? [step.predecessorId] : []
  if (steps.some(item => item.predecessorIds !== undefined || item.predecessorId !== undefined)) return []
  const index = steps.findIndex(item => item.id === step.id)
  return index > 0 ? [steps[index - 1].id] : []
}

/** Incomplete drafts stay editable, but cannot run with an ambiguous decision.
 * @param {ScenarioStep[]} steps @returns {string[]}
 */
export function getScenarioBranchDecisionReasons(steps) {
  const reasons = []
  for (const source of steps) {
    const decision = source.branchDecision
    if (decision === undefined) continue
    const label = source.name || source.id
    if (!decision || !['first-match', 'all-match'].includes(decision.mode) || !Array.isArray(decision.branches)) {
      reasons.push(`节点“${label}”的分支决策配置无效。`)
      continue
    }
    if (decision.unknownHandling !== undefined && !['ask', 'default', 'fail'].includes(decision.unknownHandling)) {
      reasons.push(`节点“${label}”的无法判断处理方式无效。`)
    }
    if (decision.unknownHandling === 'default' && !decision.branches.some(branch => branch?.isDefault === true)) {
      reasons.push(`节点“${label}”选择无法判断时进入默认分支，请先指定默认分支。`)
    }
    const targets = steps.filter(step => predecessors(steps, step).includes(source.id)).map(step => step.id)
    const branches = decision.branches
    if (!branches.length) reasons.push(`节点“${label}”的分支决策至少需要一条后续连接。`)
    if (branches.some(branch => !branch || typeof branch.targetId !== 'string' || !targets.includes(branch.targetId))
      || new Set(branches.map(branch => branch?.targetId)).size !== branches.length
      || targets.some(id => !branches.some(branch => branch?.targetId === id))) {
      reasons.push(`节点“${label}”的分支决策必须与全部后续连接一一对应。`)
    }
    for (const [index, branch] of branches.entries()) {
      if (!branch) continue
      if (branch.isDefault !== undefined && typeof branch.isDefault !== 'boolean') reasons.push(`节点“${label}”的默认分支设置无效。`)
      if (branch.isDefault === true) {
        if (index !== branches.length - 1) reasons.push(`节点“${label}”的默认分支只能放在最后。`)
      } else if (typeof branch.condition !== 'string' || !branch.condition.trim()) {
        reasons.push(`请填写节点“${label}”分支 ${index + 1} 的判断条件，或将最后一条设为默认分支。`)
      }
    }
    if (branches.filter(branch => branch?.isDefault === true).length > 1) reasons.push(`节点“${label}”最多只能设置一条默认分支。`)
  }
  return reasons
}

/** A labelled mock starting selection, never a natural-language condition evaluation.
 * @param {ScenarioStep[]} steps @returns {string[]}
 */
export function getScenarioDefaultMatchedBranchKeys(steps) {
  return steps.flatMap(step => {
    const first = Array.isArray(step.branchDecision?.branches) ? step.branchDecision.branches.find(branch => branch?.isDefault !== true) : undefined
    return first ? [getScenarioBranchKey(step.id, first.targetId)] : []
  })
}

/**
 * Keep only edges selected by reached decisions. Unselected paths stop.
 * The package scope validator blocks joins. Node-level optional
 * conditions retain the legacy pass-through behavior outside decisions.
 * @param {ScenarioStep[]} steps Resolved topological order.
 * @param {string[]} [matchedBranchKeys]
 * @param {string[]} [activeOptionalStepIds]
 * @param {string[]} [unknownDecisionIds]
 */
export function resolveScenarioBranchRoutes(steps, matchedBranchKeys = [], activeOptionalStepIds = [], unknownDecisionIds = []) {
  const reasons = getScenarioBranchDecisionReasons(steps)
  const matched = new Set(matchedBranchKeys)
  const optional = new Set(activeOptionalStepIds)
  const unknown = new Set(unknownDecisionIds)
  const unresolvedReasons = []
  const activeStepIds = []
  const routedOutStepIds = []
  const activeEdges = []
  const decisions = []
  const outgoing = new Map(steps.map(source => [source.id, steps.filter(step => predecessors(steps, step).includes(source.id))]))
  const activeIncoming = new Map(steps.map(step => [step.id, []]))
  // Callers normally pass topological order; independently sort for UI callers.
  const remaining = new Set(steps.map(step => step.id))
  const ordered = []
  while (remaining.size) {
    const next = steps.find(step => remaining.has(step.id) && predecessors(steps, step).every(id => !remaining.has(id)))
    if (!next) break
    ordered.push(next)
    remaining.delete(next.id)
  }
  for (const step of ordered) {
    const reached = !predecessors(steps, step).length || activeIncoming.get(step.id).length > 0
    if (reached) activeStepIds.push(step.id)
    else routedOutStepIds.push(step.id)
    const decision = step.branchDecision
    let selectedTargetIds = []
    if (decision) {
      const branches = Array.isArray(decision.branches) ? decision.branches : []
      const canDecide = reached && (step.required || optional.has(step.id)) && !reasons.length
      const cannotDetermine = canDecide && unknown.has(step.id)
      const handling = decision.unknownHandling || 'ask'
      const matchingIndices = canDecide && !cannotDetermine
        ? branches.flatMap((branch, index) => branch?.isDefault !== true && matched.has(getScenarioBranchKey(step.id, branch?.targetId)) ? [index] : [])
        : []
      const defaultIndex = branches.findIndex(branch => branch?.isDefault === true)
      const selectedIndices = !canDecide ? [] : cannotDetermine
        ? handling === 'default' && defaultIndex >= 0 ? [defaultIndex] : []
        : matchingIndices.length ? decision.mode === 'all-match' ? matchingIndices : matchingIndices.slice(0, 1)
          : defaultIndex >= 0 ? [defaultIndex] : []
      const selectedIndex = selectedIndices[0] ?? -1
      const status = cannotDetermine && handling !== 'default'
        ? handling === 'ask' ? 'waiting' : 'failed'
        : selectedIndex >= 0 ? 'selected' : 'skipped'
      selectedTargetIds = selectedIndices.map(index => branches[index].targetId)
      const selectedTargetId = selectedTargetIds[0] ?? null
      const reason = !reached ? '上游分支未选中，本次不进行该决策。'
        : !canDecide ? '决策所在节点未执行，本次不继续后续分支。'
          : cannotDetermine ? handling === 'ask'
            ? '分支条件无法判断，请补充本次需求并重新确认条件后继续。'
            : handling === 'fail' ? '分支条件无法判断，已按配置标记失败，后续分支不执行。'
              : `分支条件无法判断，已按配置进入默认分支 ${selectedIndex + 1}。`
          : selectedIndex < 0 ? '没有条件命中且未设置默认分支，后续分支全部跳过。'
            : branches[selectedIndex].isDefault ? `未命中前面的条件，执行默认分支 ${selectedIndex + 1}。`
              : decision.mode === 'all-match' ? `执行全部命中的分支 ${selectedIndices.map(index => index + 1).join('、')}，未命中分支跳过。`
                : `按分支顺序仅执行首个命中的分支 ${selectedIndex + 1}，其余分支跳过。`
      decisions.push({ sourceId: step.id, selectedTargetId, selectedBranchIndex: selectedIndex, selectedTargetIds, selectedBranchIndices: selectedIndices, mode: decision.mode, reason, status })
      if (status === 'waiting' || status === 'failed') unresolvedReasons.push(`节点“${step.name || step.id}”：${reason}`)
    }
    if (!reached || reasons.length) continue
    for (const target of outgoing.get(step.id) || []) {
      if (decision && !selectedTargetIds.includes(target.id)) continue
      activeEdges.push({ sourceId: step.id, targetId: target.id })
      activeIncoming.get(target.id).push(step.id)
    }
  }
  const projectedSteps = steps.map(step => ({ ...step, predecessorIds: [...(activeIncoming.get(step.id) || [])] }))
  return { ok: reasons.length === 0 && unresolvedReasons.length === 0, reasons: [...reasons, ...unresolvedReasons], activeStepIds, routedOutStepIds, activeEdges, decisions, projectedSteps }
}
