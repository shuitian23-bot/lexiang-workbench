import { cloneScenarioTestSnapshot, evaluateRuntimeAccess, evaluateScenarioRevisionPreviewAccess, getScenarioRuntimePackage, isScenarioSimulationCurrent, resolveScenarioChain, getScenarioPredecessorIds } from './scenarioSkillPackages.js'
import { getScenarioVersionSample } from './scenarioPackageTesting.js'
import { resolveScenarioBranchRoutes } from './scenarioBranchDecision.js'
import { getScenarioNodeInputs } from './scenarioNodeContracts.js'

/**
 * @typedef {import('./scenarioSkillPackages.js').ScenarioPackageDraft} ScenarioApplicationPackage
 * @typedef {import('./scenarioSkillPackages.js').ScenarioActor} ScenarioApplicationActor
 * @typedef {{packageStatus:string,versionSource:'current_revision'|'approved_release'}} ScenarioApplicationMetadata
 * @typedef {ScenarioApplicationPackage & ScenarioApplicationMetadata} ScenarioApplicationTarget
 * @typedef {{workflowConfirmed?:boolean,activeOptionalStepIds?:string[],matchedBranchKeys?:string[],unknownDecisionIds?:string[],preferPublished?:boolean}} ScenarioApplicationRequest
 * @typedef {ScenarioApplicationMetadata & {ok:boolean,reasons:string[],packageId:string,name:string,version:string,requiresConfirmation:boolean}} ScenarioApplicationEligibility
 * @typedef {{id:string,name:string,skillId:string,pinnedVersion:string,status:'completed'|'skipped'|'blocked',output:string,outputSource:'reviewed_sample'|'revision_sample'|'version_fixture'|'none'}} ScenarioApplicationNode
 * @typedef {ScenarioApplicationMetadata & {mode:'simulation',executionPerformed:false,status:'completed'|'blocked'|'confirmation_required',packageId:string,name:string,version:string,createdAt:string,summary:string,issues:string[],nodes:ScenarioApplicationNode[]}} ScenarioApplicationPreview
 */

const text = value => typeof value === 'string' ? value : ''
const identity = item => ({ packageId: text(item?.id), name: text(item?.name), version: text(item?.version), packageStatus: text(item?.packageStatus || item?.status), versionSource: item?.versionSource || 'approved_release' })
const confirmationOnly = access => access?.status === 'blocked' && access.missingWorkflowConfirmation === true
  && !access.missingPackagePermission && access.missingPermissions.length === 0 && access.missingEvidence.length === 0

/** Choose the current draft/review for local POC, otherwise preserve approved runtime selection.
 * @param {ScenarioApplicationPackage|undefined} packageItem
 * @param {{preferPublished?:boolean}} [options]
 * @returns {ScenarioApplicationTarget|undefined}
 */
export function getScenarioApplicationPackage(packageItem, options = {}) {
  if (!packageItem) return undefined
  const currentRevision = options.preferPublished !== true && ['draft', 'review'].includes(packageItem.status)
  const selected = cloneScenarioTestSnapshot(currentRevision ? packageItem : getScenarioRuntimePackage(packageItem))
  delete selected.publishedSnapshot
  return { ...selected, packageStatus: text(packageItem.status), versionSource: currentRevision ? 'current_revision' : 'approved_release' }
}

/** Preview access never changes the approval policy of the formal runtime. */
function inspectApplication(packageItem, actor, request = {}) {
  const runtime = getScenarioApplicationPackage(packageItem, request)
  if (!runtime?.id) return { runtime, reasons: ['场景技能包不存在，请重新选择。'], access: null }
  if (!text(actor?.id).trim()) return { runtime, reasons: ['请先登录后再应用场景技能包。'], access: null }
  if (['paused', 'degraded'].includes(runtime.health?.status)) {
    return { runtime, reasons: ['技能包依赖异常，已暂停应用；请恢复依赖后重新检查。'], access: null }
  }
  const activeOptionalStepIds = Array.isArray(request.activeOptionalStepIds)
    ? [...new Set(request.activeOptionalStepIds.filter(id => typeof id === 'string'))] : []
  const evidence = { workflowConfirmed: request.workflowConfirmed === true, matchedBranchKeys: Array.isArray(request.matchedBranchKeys) ? request.matchedBranchKeys : [], unknownDecisionIds: Array.isArray(request.unknownDecisionIds) ? request.unknownDecisionIds : [] }
  const access = runtime.versionSource === 'current_revision'
    ? evaluateScenarioRevisionPreviewAccess(runtime, actor, activeOptionalStepIds, evidence)
    : evaluateRuntimeAccess(runtime, actor, activeOptionalStepIds, [], evidence)
  return { runtime, access, reasons: access.status === 'blocked' ? [...access.explanations] : [] }
}

/**
 * Opening the branch selector is not execution permission. A default path is
 * only chosen after the caller supplies the current mock condition choices.
 * Defer only denials on nodes unreachable before a decision; all package,
 * audit, graph, dependency and unavoidable-node checks have already run.
 */
function canEnterBranchSelection(runtime, access) {
  if (access?.status !== 'blocked' || access.missingPackagePermission) return false
  const deniedSteps = [...(access.missingPermissions || []), ...(access.missingEvidence || [])]
  // Early lifecycle/graph/dependency failures do not contain node denials.
  if (!deniedSteps.length) return false
  const chain = resolveScenarioChain(runtime?.steps || [])
  if (!chain.ok || !chain.steps.some(step => step.branchDecision)) return false
  const byId = new Map(chain.steps.map(step => [step.id, step]))
  const beforeDecision = new Set()
  for (const step of chain.steps) {
    const parents = getScenarioPredecessorIds(chain.steps, step)
    if (!parents.length || parents.some(id => beforeDecision.has(id) && !byId.get(id)?.branchDecision)) {
      beforeDecision.add(step.id)
    }
  }
  const deferredIds = new Set(chain.steps.filter(step => !beforeDecision.has(step.id)).map(step => step.id))
  return deniedSteps.every(denial => deferredIds.has(denial.stepId))
}

/** Determine entry availability without fabricating any confirmation or approval evidence.
 * @param {ScenarioApplicationPackage|undefined} packageItem
 * @param {ScenarioApplicationActor} actor
 * @param {{preferPublished?:boolean}} [options]
 * @returns {ScenarioApplicationEligibility}
 */
export function evaluateScenarioApplicationEligibility(packageItem, actor, options = {}) {
  const { runtime, access, reasons } = inspectApplication(packageItem, actor, options)
  const ok = access?.status === 'ready' || confirmationOnly(access) || canEnterBranchSelection(runtime, access)
  return { ...identity(runtime || packageItem), ok, reasons: ok ? [] : reasons, requiresConfirmation: runtime?.requiresConfirmation === true }
}

/** Reuse current revision or approved fixed-version simulation samples without actual execution.
 * @param {ScenarioApplicationPackage|undefined} packageItem
 * @param {ScenarioApplicationActor} actor
 * @param {ScenarioApplicationRequest} request
 * @param {string} now
 * @param {import('./scenarioSkillPackages.js').PublishedSkill[]} skills
 * @returns {ScenarioApplicationPreview}
 */
export function runScenarioApplicationPreview(packageItem, actor, request = {}, now = new Date().toISOString(), skills = []) {
  const { runtime, access, reasons } = inspectApplication(packageItem, actor, request)
  const steps = resolveScenarioChain(runtime?.steps || []).steps
  /** @type {ScenarioApplicationPreview} */
  const result = {
    ...identity(runtime || packageItem), mode: 'simulation', executionPerformed: false,
    status: confirmationOnly(access) ? 'confirmation_required' : 'blocked', createdAt: now,
    summary: '', issues: reasons,
    nodes: steps.map(step => ({ id: step.id, name: step.name, skillId: step.skillId, pinnedVersion: step.pinnedVersion, status: 'blocked', output: '', outputSource: 'none' }))
  }
  if (access?.status !== 'ready') {
    result.summary = result.status === 'confirmation_required'
      ? '请先确认整个工作流的本次应用测试范围。确认仅用于 POC 模拟，不代表真实业务执行授权。'
      : '当前不能应用此技能包。未调用真实 Skill，未读取或修改业务数据。'
    return result
  }

  const effectiveIds = new Set(access.effectiveSteps.map(step => step.id))
  const routes = resolveScenarioBranchRoutes(steps, request.matchedBranchKeys || [], request.activeOptionalStepIds || [], request.unknownDecisionIds || [])
  const report = runtime.testReport
  const currentRevision = runtime.versionSource === 'current_revision'
  const currentReport = !currentRevision || (skills.length > 0 && report?.request
    && isScenarioSimulationCurrent(report, runtime, skills, runtime.testRequest || report.request))
  const samples = report?.mode === 'simulation' && report.executionPerformed === false
    && currentReport && ['completed', 'attention'].includes(report.status) && Array.isArray(report.nodes) ? report.nodes : []
  const nodesById = new Map(result.nodes.map(node => [node.id, node]))
  let completed = 0
  let fixtures = 0
  let skipped = 0
  for (const node of result.nodes) {
    if (!effectiveIds.has(node.id)) {
      node.status = 'skipped'
      skipped += 1
      continue
    }
    const hasIncompleteUpstream = getScenarioNodeInputs(routes.projectedSteps, node.id).some(input => input.kind === 'upstream'
      && effectiveIds.has(input.nodeId) && nodesById.get(input.nodeId)?.status !== 'completed')
    if (hasIncompleteUpstream) {
      result.issues.push(`节点“${node.name}”等待上游模拟样例，当前未完成。`)
      continue
    }
    const sample = samples.find(item => item.id === node.id && item.skillId === node.skillId
      && item.pinnedVersion === node.pinnedVersion && item.status === 'completed' && text(item.output).trim())
    const fixture = sample ? undefined : getScenarioVersionSample(node.skillId, node.pinnedVersion)
    if (!sample && !fixture) {
      result.issues.push(`节点“${node.name}”的 Skill 版本 ${node.pinnedVersion} 缺少${currentRevision ? '当前版本' : '已审核的'}成功模拟样例或本地精确版本样例，应用测试未完成。`)
      continue
    }
    node.status = 'completed'
    node.output = sample ? sample.output : fixture.output
    node.outputSource = sample ? (currentRevision ? 'revision_sample' : 'reviewed_sample') : 'version_fixture'
    if (fixture) fixtures += 1
    completed += 1
  }
  const incomplete = result.nodes.some(node => node.status === 'blocked')
  result.status = incomplete ? 'blocked' : 'completed'
  result.summary = `${currentRevision ? '当前版本未发布，仅用于 ' : ''}POC 应用测试${incomplete ? '未完成' : '完成'}：展示 ${completed - fixtures} 个${currentRevision ? '当前版本' : '已审核'}试运行样例、${fixtures} 个本地精确版本模拟样例；${skipped} 个条件分支未命中而跳过。未调用真实 Skill，未读取或修改业务数据。`
  return result
}
