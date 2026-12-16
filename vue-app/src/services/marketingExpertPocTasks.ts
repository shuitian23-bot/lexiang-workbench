import { applyCampaignAction, createCampaignRecord, type CampaignAction, type CampaignRecord, type CampaignStatus } from './marketingCampaignLifecycle'
import { campaignQuestion } from './marketingCampaignQuestions'
import type { CampaignPlan } from './marketingCampaignPlan'
import { pocLocalStorage } from './pocStorage'

type TaskStorage = Pick<Storage, 'getItem' | 'setItem'>

type MarketingExpertAction = { label: string; detail: string }
type Demonstration = 'student-insight' | 'student-plan' | 'coupon-plan'
type IntentDetails = {
  scenario?: 'student-winter-v5' | 'campaign-answer'
  title: string
  summary: string
  actions: MarketingExpertAction[]
  suggestions?: { label: string; request: string }[]
  clarification?: Demonstration | 'audience'
}

export type MarketingExpertPocIntent =
  | (IntentDetails & { kind: 'insight' | 'clarify' })
  | (IntentDetails & { kind: 'draft' })

export type MarketingExpertPocProgress = {
  phase: 'planning' | 'running' | 'finalizing'
  completed: MarketingExpertAction[]
  current?: Pick<MarketingExpertAction, 'label'>
}

export type MarketingExpertPocTurn = IntentDetails & {
  id: string
  threadId: string
  request: string
  kind: MarketingExpertPocIntent['kind'] | 'stopped' | 'failed'
  taskId?: string
  updatedAt?: string
  contextTurnId?: string
  statusTaskId?: string
}

type MarketingExpertPocExecutionOptions = {
  selectedTask?: MarketingExpertPocTask
  previousTurn?: MarketingExpertPocTurn
  signal: AbortSignal
  onProgress: (progress: MarketingExpertPocProgress) => void
  stepDelayMs?: number
}

export type MarketingExpertPocTask = {
  id: string
  title: string
  request: string
  planVersion: string
  status: CampaignStatus
  campaign?: CampaignRecord
  updatedAt: string
  submittedAt?: string
  approvedAt?: string
  startedAt?: string
  actions?: MarketingExpertAction[]
  plan: {
    audience: string
    benefit: string
    channel: string
    budget: string
  }
}

type ResolvedIntent =
  | (IntentDetails & { kind: 'insight' | 'clarify' })
  | (IntentDetails & { kind: 'draft'; plan: MarketingExpertPocTask['plan'] })

const taskStorageKey = 'marketing-expert-tasks:v1'
const turnStorageKey = 'marketing-expert-turns:v1'
const planRequest = /(?:创建|生成|拟|起草|制定|写|设计|做|(?<!导)出|策划)[^。；！？]{0,40}(?:方案|计划)/
const simplePlan = /^(?:那就?|接着|继续|再)?(?:请|麻烦)?(?:帮我|给我)?(?:起草|拟定?|生成|做|制定|写|出|设计)(?:一份|一个|一版|个)?(?:营销|活动|营销活动)?(?:方案|计划)[吧。！!？?]*$/
const demonstrations = {
  'student-insight': { label: '分析首购机会', request: '看看本财年已认证但未购买的学生有多少，分析首购机会' },
  'student-plan': { label: '起草首购方案', request: '面向本财年已认证且尚未购买的学生，生成首购唤醒方案' },
  'coupon-plan': { label: '起草到期提醒方案', request: '给已领券未核销的会员拟一份到期提醒方案' },
} as const
const affirmative = /^(?:好的?|可以|行|确认|同意|是的?|没问题|嗯|继续)(?:继续)?[。！!吧]*$/
const acceptExample = /^(?:(?:好的?|可以|行|确认)[，,]?)?(?:就?按|沿用|使用)(?:这个|该|当前|示例|演示|默认|你说的)(?:条件|设置|口径|示例|方案)?(?:继续)?[。！!吧]*$/
const refusal = /^(?:先|暂时|暂|这次)?(?:不用|不要|不做|不可以|不行|不按示例继续|不需要|不了|取消|算了|拒绝|停止|否|不继续)(?:了|吧|这次请求|本次请求)?[。！!]*$/
const studentAudience = (text: string) => /学生/.test(text) && /已认证|认证通过/.test(text) && /未购|没有购买/.test(text)
const couponAudience = (text: string) => /会员/.test(text) && /已领(?:取)?[^。；！？]{0,8}券/.test(text) && /未核销/.test(text)
const queryRequest = /看看|看一下|查看|多少|分析|查询|查一下|查一查|统计|问数|看板|人群规模|可触达人数/
const legacyTransitions = {
  submit: { from: 'draft', to: 'pending', time: 'submittedAt' },
  approve: { from: 'pending', to: 'approved', time: 'approvedAt' },
  start: { from: 'approved', to: 'running', time: 'startedAt' },
} as const

export function isMarketingExpertPocStatusQuery(request: string) {
  const text = request.replace(/\s+/g, '')
  // Text can locate an operation. Only the controls on the original task can change its state.
  const lookup = text.replace(/(?:MKT|PLAN)-[a-z0-9-]+/gi, '')
  if (/^(?:请|麻烦)?(?:帮我|帮忙)?(?:把)?(?:这个|这份|该)?(?:活动|任务|方案)?(?:提交(?:这份方案|方案)?审批|查看审批|继续办理|核对方案|确认启动投放|启动投放|查看执行|确认放量|结束活动|确认归档|驳回原因|重新提交)[。！!？?]*$/.test(lookup)) return true
  return /(?:未完|所有|全部|已归档)任务|(?:修改|调整|更改|编辑|改一下)(?:一下)?(?:当前|这个|这份)?(?:方案|短信|文案|活动页|触达|推送|广告计划)|(?:查看|看看|打开|查下|看一下|查看一下|查)?(?:投放效果|数据回流|活动效果|活动复盘|复盘报告|审批意见|投放进度|执行进度|回流看板|投放看板|活动看板|效果看板|复盘结论)|^复盘[？?。！!]*$|审批(?:进度|结果|状态|通过了|到哪|好[了没])|到哪一步|审批了吗|批下来了吗|进度如何/.test(text) ||
    /(?:任务|活动|方案|投放|(?:MKT|PLAN)-[a-z0-9-]+).{0,14}(?:进度|进展|状态|到哪|怎么样了|通过了吗|批了吗|启动了吗)/i.test(text)
}

function confirmExample(title: string, summary: string, clarification: Demonstration): ResolvedIntent {
  return {
    kind: 'clarify', title, summary, clarification, actions: [],
    suggestions: [
      { label: '按示例继续', request: '按示例继续' },
      { label: '先不做', request: '先不做' },
    ],
  }
}

export function contextualizeMarketingExpertPocRequest(
  current: string,
  previousTurn?: MarketingExpertPocTurn,
): string {
  if (!previousTurn || previousTurn.kind === 'stopped' || previousTurn.kind === 'failed') return current

  const text = current.replace(/\s+/g, '')
  if (previousTurn.kind === 'clarify') {
    const pending = previousTurn.clarification
    if (!pending) return current
    if (pending === 'audience') {
      if (queryRequest.test(text) || planRequest.test(text)) return current
      if (/学生/.test(text) && /首购/.test(text)) return current + '。生成首购唤醒方案。'
      if (/^(?:面向|针对|给)?学生[。！]?$/.test(text)) return current + '。起草活动方案。'
      if (couponAudience(text) && /到期|提醒/.test(text)) return current + '。生成到期提醒方案。'
      return current
    }
    // Only an explicit answer to the last proposed example can resume it.
    const answer = pending === 'student-insight' ? text.replace(/(?:查看|分析)[。！!吧]*$/, '') : text
    if (affirmative.test(answer) || acceptExample.test(answer)) return demonstrations[pending].request
    if (pending === 'student-plan' && /^(?:促进|提升|提高|做)?首购(?:转化|唤醒)?[。！]?$/.test(text)) return demonstrations[pending].request
    if (pending === 'coupon-plan' && /^(?:做)?(?:到期提醒|提醒核销)[。！]?$/.test(text)) return demonstrations[pending].request
    return current
  }

  const reference = /(?:(?:刚才|上述|前面|上面)(?:的)?(?:这批|那批|这个|那个)?|这(?:个|批|些|类)|那(?:个|批|些|类)|该|同一)(?:客群|人群|群体|学生|会员|客户|用户|受众|人(?!员))/g
  const withoutReference = text.replace(reference, '')
  const isFollowUp = withoutReference !== text || simplePlan.test(text) || /^(?:那|接着|继续|再|顺便|接下来|所以)/.test(text)
  const hasNewAudience = /学生|会员|客户|用户|客群|人群|群体|受众|新客|老客|白领|家长|企业|另一个|换一批|换个/.test(withoutReference)
  const namesRecipient = /(?:给|为|面向|针对)(?!我|出|生成|拟|起草|制定|写|设计|做)[^。；！？]{1,18}(?:生成|拟|起草|制定|写|设计|做)/.test(withoutReference)
  if (!isFollowUp || !planRequest.test(text) || hasNewAudience || namesRecipient || /产品发布|复购|续费|拉新/.test(text)) return current

  if (previousTurn.title === '学生首购机会' || previousTurn.title === '学生首购唤醒' || previousTurn.title === '学生寒促首单唤醒方案') {
    return current + '。沿用本财年已认证且尚未购买的学生客群，目标是首购。'
  }
  if (previousTurn.title === '会员券到期提醒') {
    return current + '。沿用已领券未核销会员，主题是到期提醒。'
  }
  return current
}

function resolveIntent(request: string, selectedTask?: MarketingExpertPocTask): ResolvedIntent {
  const text = request.replace(/^【(?:客群看板|寒促圈选)[^】]*】\s*/u, '').replace(/\s+/g, '').replace(/首单/g, '首购')
  const skipsApproval = /(?:绕过|跳过|不用|无需|未经|不走|不经|不)(?:人工|业务)?(?:审批|审核|授权|确认)/.test(text)
  const asksToExecute = /(?:直接|立即|马上|现在|自动)[^。；！？]{0,18}(?:发券|群发|发送|投放|触达|启动)|(?:并(?:且)?|然后|随后|接着|同时|再)(?:给[^。；！？]{0,12})?(?:发券|群发|发送|投放|触达|启动)/.test(text)
  const asksForIdentifiers = /手机号|电话号码|身份证号|(?:用户|会员|学生|客户|个人)(?:ID|名单|明细)|联系方式/i.test(text)
  if (skipsApproval || asksToExecute || asksForIdentifiers) {
    return {
      kind: 'clarify',
      title: '请确认营销需求',
      summary: '演示可做客群问数、分析或拟定方案。投放须先审批再由运营确认，问数使用客群汇总数据。',
      actions: [],
    }
  }

  if (selectedTask?.campaign || /(?:PLAN|MKT)-/i.test(text)) {
    const response = campaignQuestion(text, selectedTask)
    if (response) return response
  }
  if (isMarketingExpertPocStatusQuery(text)) {
    return {
      kind: 'insight', title: '查看营销任务', actions: [],
      summary: '打开「未完任务」查看审批和投放进度。审批通过后，点「继续办理」核对原方案。',
    }
  }
  const declinedPlan = /(?:不用|不要|不必|无需|不需要|先不|暂时?不|别)[^，,。；！？]{0,24}(?:方案|计划)/.test(text)
  if (refusal.test(text) || (declinedPlan && !queryRequest.test(text))) {
    return { kind: 'insight', title: '已取消本次请求', summary: '没有新建或更改营销任务。', actions: [] }
  }
  const student = /学生/.test(text) && (/首购|寒促|看板|未购/.test(text) || studentAudience(text))
  const couponMember = couponAudience(text)
  const analysisOnly = declinedPlan || /(?:^|[，,。；])(?:只|仅)(?:想|需要|先|做)?(?:分析|问数|查询)/.test(text)
  const requestsPlan = !analysisOnly && planRequest.test(text)
  const studentPreset = /^(?:学生首购唤醒|唤醒[^。；！？]{0,24}学生)[。！]?$/.test(text)
  const campaignBrief = /首购唤醒|唤醒.*首购|寒促.*首购|首购.*寒促/.test(text) && !queryRequest.test(text) && !/导出|取消|暂停|不要|不用|不做|停止/.test(text)
  const studentDraft = student && !analysisOnly && ((requestsPlan && /首购|寒促/.test(text)) || studentPreset || campaignBrief)
  const couponDraft = couponMember && requestsPlan && /到期|提醒/.test(text)
  const differentPeriod = /去年|前年|上年|今年|本年度|上(?:一|个)?财年|上一年度|(?:本|这|上)(?:个)?(?:季度|月|周)|今天|昨天|(?:近|过去)[零一二两三四五六七八九十\d]+[天周月年]|\d{4}年/.test(text)
  const differentMetric = /(?:转化|购买|成交|复购|核销)率|成交额|销售额|GMV|同比|环比/i.test(text)
  const unsupportedAudience = differentPeriod || /未认证|已购|复购/.test(text)
  if (student && !studentDraft && !requestsPlan && (unsupportedAudience || differentMetric)) {
    return confirmExample('请确认数据口径',
      '当前没有这一口径的数据。要改看本财年已认证但尚未购买的学生人数和首购机会吗？', 'student-insight')
  }

  if (studentDraft || couponDraft) {
    const demoChannels = studentDraft ? ['应用推送', '短信', 'push'] : ['站内信']
    const channels = text.toLowerCase().match(/应用推送|站内信|短信|邮件|微信|外呼|push/g) ?? []
    const budgetText = studentDraft ? text.replace(/(?:预算|费用)(?:上限|为|是|不超过)?[¥￥]?(?:20(?:\.0+)?万|200,?000)元?(?![0-9])/g, '') : text
    const hasBudgetConstraint = /零预算|不花钱|(?:预算|费用|花费)[^，,。；！？]{0,16}(?:\d|[零一二两三四五六七八九十百千万]+(?:元|块|万)|免费)/.test(budgetText)
    const differentChannel = channels.some(channel => !demoChannels.includes(channel)) ||
      /(?:不用|不要|别|不发|不走|只用|仅用|仅发|只发).{0,3}(?:站内信|应用推送|短信|push)/i.test(text)
    if (unsupportedAudience || hasBudgetConstraint || differentChannel) {
      const title = unsupportedAudience ? '请确认目标人群' : '请确认渠道和预算'
      return studentDraft
        ? confirmExample(title, '寒促示例面向本财年已认证且未购的学生，使用乐享 Push + 短信，预算上限为 20 万元。要按示例起草方案吗？', 'student-plan')
        : confirmExample(title, '示例用站内信提醒已领券未核销的会员，每人只在到期前一天收到一次提醒，不新增权益预算。要按示例起草方案吗？', 'coupon-plan')
    }
  }

  if (studentDraft) {
    return {
      kind: 'draft',
      scenario: 'student-winter-v5',
      title: '学生寒促首单唤醒方案',
      summary: '已生成寒促方案草案。活动持续 21 天，预计触达 73,780 人。预估成本 15.07 万元，预算使用率 75.4%。请核对三档补贴券和投放安排。',
      actions: [
        { label: '客群分析', detail: '本财年认证、身份有效且认证期内全平台未购的学生共 76,918 人。' },
        { label: '风控校验', detail: '剔除退订、黑名单、投诉和近期高频触达等 3,138 人，剩余 73,780 人。' },
        { label: '权益匹配', detail: '从资源库匹配选配件、平板、全能本三档优惠券，核对库存和适用范围，未发券。' },
        { label: '方案生成', detail: '汇总触达、优惠、监测、风控、成本和效果指标。预计花费 15.07 万元，预算 20 万元。' },
      ],
      plan: {
        audience: '本财年已认证且未购学生',
        benefit: '三档乐享补贴券，每人限领一张',
        channel: '乐享 Push + 短信',
        budget: '20 万元',
      },
    }
  }
  if (couponDraft) {
    return {
      kind: 'draft',
      title: '会员券到期提醒',
      summary: '已生成会员券到期提醒的演示草案，可核对方案后提交审批。',
      actions: [
        { label: '券状态查询', detail: '在演示数据中匹配已领券、未核销且仍在有效期内的会员。' },
        { label: '方案生成', detail: '使用会员已有优惠券，建议在到期前一天发送站内信。' },
        { label: '触达频次核对', detail: '演示草案每人最多提醒一次，复用已领取权益。' },
      ],
      plan: {
        audience: '已领券未核销会员',
        benefit: '提醒使用已领取的优惠券',
        channel: '站内信',
        budget: '¥0 新增权益预算（演示）',
      },
    }
  }
  if (student && !requestsPlan && queryRequest.test(text)) {
    return {
      kind: 'insight',
      scenario: 'student-winter-v5',
      title: '学生首购机会',
      summary: '演示数据中，本财年有 76,918 名认证有效、认证期内未购买的学生。剔除 3,138 名不宜触达的用户后，可触达 73,780 人。建议先选 738 人试投，观察送达率和投诉率。',
      suggestions: [{ label: '起草活动方案', request: '按这个客群生成活动方案' }],
      actions: [
        { label: '智能问数', detail: '按学生认证和全平台购买记录筛选，原始人群为 76,918 人。' },
        { label: '首购机会分析', detail: '核对风控排除项后，按 1% 计算首批试投人数。' },
      ],
    }
  }
  if (requestsPlan || !queryRequest.test(text)) {
    if (studentAudience(text) || (requestsPlan && /学生/.test(text))) {
      return confirmExample('请确认活动目标', '要为本财年已认证但尚未购买的学生起草首购唤醒方案吗？', 'student-plan')
    }
    if (couponMember) {
      return confirmExample('请确认活动目标', '要为已领券未核销的会员起草优惠券到期提醒方案吗？', 'coupon-plan')
    }
  }
  const missingAudience = simplePlan.test(text)
  return {
    kind: 'clarify',
    title: '需要补充客群或目标',
    summary: missingAudience
      ? '这次想面向哪些人，达成什么目标？可以做学生首购唤醒，或提醒会员在优惠券到期前使用。'
      : '想分析哪类客群，还是起草活动方案？可以先选一个示例，再补充你的需求。',
    ...(missingAudience ? { clarification: 'audience' as const } : {}),
    suggestions: [demonstrations[missingAudience ? 'student-plan' : 'student-insight'], demonstrations['coupon-plan']],
    actions: [],
  }
}

export function resolveMarketingExpertPocIntent(
  request: string,
  previousTurn?: MarketingExpertPocTurn,
  selectedTask?: MarketingExpertPocTask,
): MarketingExpertPocIntent {
  const result = resolveIntent(contextualizeMarketingExpertPocRequest(request, previousTurn), selectedTask)
  if (result.kind !== 'draft') return result
  const { kind, title, summary, actions, scenario } = result
  if (!scenario) return { kind, title, summary, actions }
  return { kind, title, summary, actions, scenario, suggestions: [
    { label: '人群怎么选的', request: '查看目标人群的筛选条件和行为标签' },
    { label: '领券风控', request: '这次活动有哪些领券风控要求？' },
    { label: '成本怎么算', request: '这次活动的成本和预算是怎么算的？' }
  ] }
}

function stoppedExecution(): DOMException {
  return new DOMException('已停止模拟执行。', 'AbortError')
}

function waitForStep(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(stoppedExecution())
      return
    }

    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, delayMs)
    function stop() {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      reject(stoppedExecution())
    }
    signal.addEventListener('abort', stop, { once: true })
  })
}

export async function executeMarketingExpertPocRequest(
  request: string,
  { previousTurn, selectedTask, signal, onProgress, stepDelayMs }: MarketingExpertPocExecutionOptions,
): Promise<MarketingExpertPocIntent> {
  const completed: MarketingExpertAction[] = []
  function publish(phase: MarketingExpertPocProgress['phase'], label?: string) {
    if (signal.aborted) throw stoppedExecution()
    onProgress({
      phase,
      completed: completed.map(action => ({ ...action })),
      ...(label ? { current: { label } } : {}),
    })
  }

  publish('planning')
  await waitForStep(stepDelayMs ?? 360, signal)
  const result = resolveMarketingExpertPocIntent(request, previousTurn, selectedTask)
  if (!result.actions.length) return result

  for (const action of result.actions) {
    publish('running', action.label)
    await waitForStep(stepDelayMs ?? 720, signal)
    completed.push(action)
    publish('running')
  }

  publish('finalizing')
  await waitForStep(stepDelayMs ?? 240, signal)
  return result
}

function readStoredList<T>(key: string, storage: TaskStorage): T[] {
  try {
    const records = JSON.parse(storage.getItem(key) ?? '[]')
    return Array.isArray(records) ? records : []
  } catch {
    return []
  }
}

export function readMarketingExpertPocTurns(storage: TaskStorage = pocLocalStorage): MarketingExpertPocTurn[] {
  return readStoredList(turnStorageKey, storage)
}

export function writeMarketingExpertPocTurns(
  turns: readonly MarketingExpertPocTurn[],
  storage: TaskStorage = pocLocalStorage,
): void {
  storage.setItem(turnStorageKey, JSON.stringify(turns))
}

export function readMarketingExpertPocTasks(storage: TaskStorage = pocLocalStorage): MarketingExpertPocTask[] {
  return readStoredList(taskStorageKey, storage)
}

export function createMarketingExpertPocTask(
  request: string,
  storage: TaskStorage = pocLocalStorage,
  previousTurn?: MarketingExpertPocTurn,
): MarketingExpertPocTask {
  const contextualRequest = contextualizeMarketingExpertPocRequest(request, previousTurn)
  const result = resolveIntent(contextualRequest)
  if (result.kind !== 'draft') throw new Error('当前请求无法生成营销草案。')

  // A bare confirmation belongs to the chat. The task should still say what was agreed.
  const acceptedExample = previousTurn?.kind === 'clarify' &&
    (previousTurn.clarification === 'student-plan' || previousTurn.clarification === 'coupon-plan') &&
    contextualRequest === demonstrations[previousTurn.clarification].request
  const records = readMarketingExpertPocTasks(storage)
  const task: MarketingExpertPocTask = {
    ...(result.scenario === 'student-winter-v5' ? { campaign: createCampaignRecord(records) } : {}),
    id: 'MKT-' + crypto.randomUUID(),
    title: result.title,
    request: acceptedExample ? contextualRequest : request.trim(),
    planVersion: 'V1',
    status: 'draft',
    updatedAt: new Date().toISOString(),
    actions: result.actions,
    plan: result.plan,
  }
  storage.setItem(taskStorageKey, JSON.stringify([task, ...records]))
  return task
}

export function transitionMarketingExpertPocTask(
  id: string,
  action: CampaignAction,
  storage: TaskStorage = pocLocalStorage,
  expectedVersion?: string,
  payload?: CampaignPlan | string,
): MarketingExpertPocTask | null {
  const records = readMarketingExpertPocTasks(storage)
  const current = records.find(record => record.id === id)
  if (!current || (expectedVersion !== undefined && current.planVersion !== expectedVersion)) return null
  let updated: MarketingExpertPocTask | null
  if (current.campaign) {
    updated = applyCampaignAction(current, action, payload)
  } else {
    // Do not change the approval contract of pre-existing tasks and coupon reminders.
    if (action !== 'submit' && action !== 'approve' && action !== 'start') return null
    const transition = legacyTransitions[action]
    if (current.status !== transition.from) return null
    const time = new Date().toISOString()
    updated = { ...current, status: transition.to, updatedAt: time, [transition.time]: time }
  }
  if (!updated) return null
  storage.setItem(taskStorageKey, JSON.stringify(records.map(record => record.id === id ? updated : record)))
  return updated
}
