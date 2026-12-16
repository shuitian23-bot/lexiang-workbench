import type { MarketingExpertPocIntent, MarketingExpertPocTask } from './marketingExpertPocTasks'
import { campaignSections } from './marketingCampaignPlan'

type Answer = MarketingExpertPocIntent & { kind: 'insight' }

// A follow-up reads the selected version. It never edits, submits or starts a campaign.
export function campaignQuestion(text: string, task?: MarketingExpertPocTask): Answer | undefined {
  const question = text.replace(/(?:MKT|PLAN)-[\w-]+/ig, '')
  if (/生成|起草|制定|创建|改为|改成|修改|调整|提交|取消|发给|投放给|导出|不要|暂停|上周|上月|去年|本月|昨天|今天|复购|未认证|其他|另外|新建/.test(question)) return
  if (!/怎么|为什么|如何|哪些|什么|多少|哪几|多久|能否|吗|看|查|补充|说明|介绍|解释|[？?]/.test(question)) return
  const topics = [
    ['文案', /文案|推送内容|短信内容/],
    ['受众', /行为标签|筛选条件|圈选条件|剔除|排除|目标人群|可触达|筛选.*人|人群.*选/],
    ['风控', /风控|防刷|免打扰|熔断|限频/],
    ['触达', /触达频次|触达渠道|怎么触达|试投|灰度|放量条件|分批|短信.*发|发几次/],
    ['权益', /哪.*券|补贴券|优惠券|券档|几档|领券规则/],
    ['成本', /预算|费用|成本|花费|花了|花多少/],
    ['效果', /效果|转化率|点击率|投诉率|核销率|领券率|ROI|回流数据/i]
  ] as const
  const topic = topics.find(([, pattern]) => pattern.test(question))?.[0]
  if (!topic) return
  if (!task?.campaign) {
    if (!task) return { kind: 'insight', title: '查看营销任务', actions: [], summary: '请先选择要查看的活动。' }
    return
  }
  const { plan } = task.campaign
  const rows = campaignSections(plan).flatMap(section => section.rows)
  const field = (label: string) => rows.find(row => row.label === label)?.value ?? ''
  const answer = (title: string, skill: string, summary: string): Answer => ({
    kind: 'insight', scenario: 'campaign-answer', title, summary,
    actions: [{ label: skill, detail: '已核对「' + plan.title + '」' + task.planVersion + ' 的' + title + '。' }]
  })
  const finished = task.status === 'archived' || task.status === 'review'
  switch (topic) {
    case '文案':
      return answer('触达文案', '方案查询', plan.copy)
    case '受众':
      return answer('人群筛选条件', '客群分析', field('圈选条件') + field('目标人数'))
    case '风控':
      return answer('领券风控要求', '风控校验', field('校验环节') + field('优惠限制') + field('预算控制'))
    case '触达':
      return answer('触达安排', '方案查询', field('投放节奏') + field('触达频次'))
    case '权益':
      return answer('三档补贴券', '权益匹配', ['选配件', '平板', '全能本'].map(item => item + field(item)).join('，') + '。' + field('领取规则'))
    case '成本':
      return answer('活动成本', '成本核算', finished
        ? '本次实际支出 15.07 万元，其中券补贴 14.94 万元、短信费用 0.13 万元，比预算少 4.93 万元。'
        : '券补贴预计 14.94 万元，短信费用约 0.13 万元。' + field('预算使用') + field('预算控制'))
    case '效果':
      if (finished) return answer('活动复盘', '智能问数', task.campaign.reviewNote || '活动已结束，覆盖 73,780 人。首购转化率为 3.0%，ROI 为 1 : 48.2。短信点击表现偏弱，建议优先优化文案。')
      if (task.status === 'observing') return answer('第 14 天投放效果', '智能问数', '触达成功率 93.7%，点击率 8.9%，领券率 31.3%，核销率 24.8%，投诉率 0.12%。首购转化率 3.0%，预估 ROI 为 1 : 48.2。')
      if (task.status === 'running') return answer('首批投放情况', '投放进度查询', '首批试投 738 人。请在执行记录里核对送达率和投诉率是否达标，确认放量后再查看整体效果。')
      return answer('首购转化目标', '方案查询', '还没有启动投放，暂无实际转化数据。首购转化目标为 3.0%，预估 ROI 为 1 : 48.2。')
  }
}
