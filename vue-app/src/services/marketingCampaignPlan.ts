// The V5 demo has one fixed audience, offer inventory and cost model.
// Only operator-owned copy, the landing page and plan names vary by version.
export type CampaignPlan = {
  title: string
  copy: string
  landingPage: string
  pushName: string
  smsName: string
}

export function createCampaignPlan(): CampaignPlan {
  return {
    title: '学生寒促首单唤醒方案',
    copy: 'Push｜【学生首购礼】领取学生专享补贴券，首单最高立减 100 元。\n短信｜【联想】学生首购专享补贴券，最高立减 100 元，点击领取 lnvo.cn/stu8 退订回 R',
    landingPage: 'https://activity.lenovo.com.cn/gwptdc/guanwang/dacu.html',
    pushName: '学生首购_20261221_Push',
    smsName: '学生首购_20261221_短信'
  }
}

export const campaignFields = [
  { key: 'title', label: '活动主题' },
  { key: 'copy', label: '触达文案' },
  { key: 'landingPage', label: '落地活动页' },
  { key: 'pushName', label: 'Push 广告计划' },
  { key: 'smsName', label: '短信广告计划' }
] as const

function isCampaignLink(value: string) {
  if (!/^https:\/\/[^/]/i.test(value) || /[\s\\]/.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password
  } catch {
    return false
  }
}

export function campaignFieldErrors(plan: CampaignPlan) {
  const errors: Partial<Record<keyof CampaignPlan, string>> = {}
  for (const { key, label } of campaignFields) {
    if (typeof plan?.[key] !== 'string' || !plan[key].trim()) errors[key] = '请填写' + label + '。'
  }
  if (!errors.landingPage && !isCampaignLink(plan.landingPage.trim())) {
    errors.landingPage = '请填写以 https:// 开头的完整活动页地址。'
  }
  if (!errors.smsName && !errors.pushName && plan.smsName.trim() === plan.pushName.trim()) {
    errors.smsName = '请为两个渠道设置不同的广告计划名称。'
  }
  return errors
}

export function validateCampaignPlan(plan: CampaignPlan): string {
  return Object.values(campaignFieldErrors(plan))[0] || ''
}

type CampaignSection = {
  title: string
  hint: string
  rows: { label: string; value: string; link?: boolean }[]
}

export function campaignSections(plan: CampaignPlan): CampaignSection[] {
  const landing = { label: '落地活动页', value: plan.landingPage, link: isCampaignLink(plan.landingPage) }
  const audience = '本财年通过认证、学生身份仍有效，且认证周期内在全平台均未购买的学生。'
  const excludes = '剔除已退订、列入黑名单、有投诉记录或近 7 天频繁收到消息的用户。'
  const timing = '2026-12-21 10:00 至 2027-01-10 24:00，共 21 天'
  const frequency = '优先使用乐享 Push。每天最多发起一批短信，仅补充触达尚未收到消息的人。两渠道合并去重，活动期间每人最多触达一次。'
  const trial = '首日先向 1% 的人群（738 人）试投，送达率和投诉率达标后再放量。'
  const benefits = '按商品品类匹配补贴券，每人限领 1 张，三档券不能叠加使用。'
  return [
    {
      title: '活动需求', hint: '学生首购转化 · 2026-12-21 至 2027-01-10',
      rows: [
        { label: '活动主题', value: plan.title },
        { label: '运营目标', value: '促进学生首购，目标转化率为 3.0%。' },
        { label: '目标人群', value: audience },
        { label: '活动周期', value: timing },
        { label: '风控策略', value: '核验学生身份，识别异常领券、下单和核销行为。' },
        landing
      ]
    },
    {
      title: '触达方案', hint: '首批试投 738 人，达标后放量',
      rows: [
        { label: '活动主题', value: plan.title },
        { label: '投放时间', value: timing },
        { label: '渠道与平台', value: '乐享 App 推送（安卓和 iOS）、手机短信' },
        { label: '圈选条件', value: audience + excludes },
        { label: '目标人数', value: '从原始的 76,918 人中排除 3,138 人，可触达 73,780 人。' },
        { label: '投放节奏', value: trial },
        { label: '触达频次', value: frequency },
        { label: '触达文案', value: plan.copy },
        { label: '资产要求', value: '无' },
        { label: 'A/B 测试', value: '本次不支持' },
        landing
      ]
    },
    {
      title: '优惠匹配', hint: '三档乐享补贴券，每人限领一张',
      rows: [
        { label: '选配件', value: '满 299 元减 30 元' },
        { label: '平板', value: '满 1,000 元减 50 元' },
        { label: '全能本', value: '满 4,000 元减 100 元' },
        { label: '券码来源', value: '运营从资源库指定已有券码，系统已核对库存和适用范围（模拟）。' },
        { label: '领取规则', value: benefits }
      ]
    },
    {
      title: '渠道监测', hint: '两条广告计划分别跟踪发送和转化',
      rows: [
        { label: 'Push 广告计划', value: plan.pushName },
        { label: '短信广告计划', value: plan.smsName },
        { label: '监测方式', value: '运营确认启动后，系统为两个渠道分别创建广告计划并绑定监测码，按消息编号核对回执。' }
      ]
    },
    {
      title: '风控策略', hint: '校验身份、限制频次，预算用满即停发',
      rows: [
        { label: '策略名称', value: '学生首购券异常领取防控策略' },
        { label: '适用商城', value: '联想官网、乐享商城，不含 EPP 商城' },
        { label: '生效时间', value: '2026-12-21 00:00 至 2027-01-10 23:59' },
        { label: '校验环节', value: '按 Lenovo ID 核验学生身份及购买记录，实时检查领券、首单下单与核销行为。' },
        { label: '风险权重', value: '高' },
        { label: '风险类别', value: '机器注册或登录、异常设备或风险设备登录、异常高频操作、营销任务作弊、抢购作弊、虚假学生认证。' },
        { label: '人群筛选', value: excludes },
        { label: '频次控制', value: '平台上限为每人每周 2 次。' + frequency },
        { label: '优惠限制', value: benefits },
        { label: '灰度校验', value: trial },
        { label: '预算控制', value: '成本达到 16 万元（80%）时预警，达到 20 万元（100%）时停发。ROI 低于参考线时提示运营调整。' }
      ]
    },
    {
      title: '运营成本', hint: '券补贴 14.94 万元，短信费用 0.13 万元',
      rows: [
        { label: '预计核销', value: '共 2,213 张，平均每张约 67.5 元。全能本 996 张（9.96 万元）、平板 664 张（3.32 万元）、选配件 553 张（1.66 万元）。' },
        { label: '触达费用', value: '乐享 Push 免费，预计发送短信 25,823 条，每条 0.05 元。' },
        { label: '预算使用', value: '预计支出 15.07 万元，占预算 20 万元的 75.4%，剩余 4.93 万元。' },
        { label: '预估 ROI', value: '1 : 48.2。参考同类活动 3.0% 的首购转化率和 3,285 元的客单价，预计带动 GMV 约 727 万元。' }
      ]
    },
    {
      title: '数据监控', hint: '对比不同渠道和素材的转化表现',
      rows: [
        { label: '触达表现', value: '覆盖人数、触达成功率、点击率' },
        { label: '转化与收益', value: '领券率、核销率、首购转化率、ROI' },
        { label: '用户反馈', value: '投诉率、退订率' },
        { label: '对比维度', value: '对比乐享 Push 与短信的表现，分素材核对点击和转化结果。' }
      ]
    }
  ]
}
