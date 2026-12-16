// V5.0 学生寒促示例。过程、阶段回执和活动复盘分别展示，不用汇总比例倒推未回传的明细。
export const pilotSteps = [
  { name: '数据看板 · 圈人分组', duty: '核对原始人群', receipt: '76,918 名学生符合初筛条件' },
  { name: '学生认证校验', duty: '核验身份和购买记录', receipt: '在校身份有效，认证周期内全平台未购买' },
  { name: '风控策略生效', duty: '排除风险和免打扰账号', receipt: '拦截 3,138 人，剩余 73,780 人' },
  { name: '广告计划创建', duty: '创建两条渠道计划', receipt: '已创建乐享 Push 和短信计划' },
  { name: '监测码挂载', duty: '关联消息回执', receipt: '两条计划已关联监测码，可按消息编号对账' },
  { name: 'Push 触达', duty: '乐享 App 推送', receipt: '已向首批 738 人推送' },
  { name: '券码发放', duty: '从资源库调取补贴券', receipt: '三档券互斥，每人限领一张' },
  { name: '数据回流', duty: '检查送达率和投诉率', receipt: '灰度回执已核对，两项指标达标' }
]

export const pilotSms = { name: '短信触达', duty: '补充触达未收到推送的学生', receipt: '首批仅使用乐享 Push' }

export const expandedSnapshot = [
  ...pilotSteps.slice(0, 5).map(step => ({ ...step, progress: 100 })),
  { ...pilotSteps[5], progress: 62, receipt: '按批准的人群包分批推送' },
  { ...pilotSms, progress: 41, receipt: '计划发送 25,823 条，排除已触达用户' },
  { ...pilotSteps[6], progress: 55 },
  { ...pilotSteps[7], progress: 38, receipt: '按消息编号匹配触达、领券和核销回执' }
]

export const marketingMetrics = [
  { label: '覆盖人数', value: '73,780', meta: '已剔除 3,138 人' },
  { label: '触达成功率', value: '93.7%', meta: '高于同类活动 1.2 个百分点' },
  { label: '点击率', value: '8.9%', meta: '短信点击表现偏弱' },
  { label: '领券率', value: '31.3%', meta: '高于均值 4.2 个百分点' },
  { label: '核销率', value: '24.8%', meta: '全能本和平板券为主' },
  { label: '预估 ROI', value: '1 : 48.2', meta: '首购转化率 3.0%' },
  { label: '投诉率', value: '0.12%', meta: '上限 0.5%' },
  { label: '退订率', value: '0.35%', meta: '上限 0.8%' }
]

// The source supplies only SVG coordinates, not daily counts.
export const marketingTrend = [
  { key: 'reach', label: '触达人数', points: '40,150 80,140 120,132 160,120 200,118 240,110 280,104 320,100 360,96 400,92 440,90 480,88 520,86 560,84' },
  { key: 'claim', label: '领券数', points: '40,168 80,160 120,154 160,146 200,140 240,134 280,128 320,122 360,116 400,110 440,106 480,102 520,98 560,94' },
  { key: 'redeem', label: '核销数', points: '40,176 80,174 120,172 160,168 200,164 240,160 280,156 320,150 360,144 400,138 440,132 480,126 520,120 560,114' }
]

export const marketingChannels = [
  { channel: '乐享 Push', sent: '47,957', cost: '0 元' },
  { channel: '短信', sent: '25,823', cost: '0.13 万元' }
]

export const marketingTargets = [
  { name: '覆盖人数', target: '≥ 70,000', actual: '73,780', rate: '105.4%' },
  { name: '首购转化率', target: '≥ 3.0%', actual: '3.0%', rate: '100%' },
  { name: 'ROI', target: '≥ 1 : 40', actual: '1 : 48.2', rate: '120.5%' },
  { name: '投诉率', target: '≤ 0.5%', actual: '0.12%', rate: '—' },
  { name: '退订率', target: '≤ 0.8%', actual: '0.35%', rate: '—' }
]

export const marketingCoupons = [
  { name: '全能本', benefit: '满 4,000 减 100', redeemed: '996 张', cost: '9.96 万元' },
  { name: '平板', benefit: '满 1,000 减 50', redeemed: '664 张', cost: '3.32 万元' },
  { name: '选配件', benefit: '满 299 减 30', redeemed: '553 张', cost: '1.66 万元' }
]

export const defaultReview = '本次活动覆盖 73,780 名学生，首购转化率达到 3.0%，ROI 为 1 : 48.2。下次建议保留学生认证校验、1% 灰度和分品类补贴，优先保障全能本和平板券库存。短信开头直接写明优惠，发送前排除已触达的用户。'
