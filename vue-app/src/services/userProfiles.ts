import {
  ATTRIBUTE_FIELD_DEFINITIONS,
  createDefaultAttributeRule,
  getAttributeDefinition,
  materializeAttributeDateRule,
  normalizeAttributeRule,
  type AttributeRule,
  type RuleConnector
} from './userProfileAttributeRules'
import {
  BEHAVIOR_DATE_MODE_OPTIONS,
  BEHAVIOR_DEFINITIONS,
  BEHAVIOR_METRIC_OPERATOR_OPTIONS,
  createDefaultBehaviorRule,
  getBehaviorDefinition,
  getBehaviorDimensionDefinition,
  normalizeBehaviorRule,
  type BehaviorAction,
  type BehaviorDimension,
  type BehaviorMetric,
  type BehaviorRule
} from './userProfileBehaviorRules'

export {
  ATTRIBUTE_FIELD_DEFINITIONS,
  createDefaultAttributeRule,
  getAttributeDefinition,
  materializeAttributeDateRule,
  normalizeAttributeRule,
  BEHAVIOR_DATE_MODE_OPTIONS,
  BEHAVIOR_DEFINITIONS,
  BEHAVIOR_METRIC_OPERATOR_OPTIONS,
  createDefaultBehaviorRule,
  getBehaviorDefinition,
  getBehaviorDimensionDefinition,
  normalizeBehaviorRule
}
export type { AttributeRule, RuleConnector, BehaviorRule }

export interface ProfileFilters {
  startDate: string
  endDate: string
  channel: string
  memberGroup: string
  memberLevel: string
  boundStatus: string
  groupLogic: RuleConnector
  attributeRules: AttributeRule[]
  behaviorRules: BehaviorRule[]
}

export interface ProfileBehavior extends Record<string, unknown> {
  date: string
  action: string
  target: string
  keyword: string
  url: string
  count: number
  kind: BehaviorAction
  dimensions: Partial<Record<Exclude<BehaviorDimension, ''>, string>>
  metrics: Partial<Record<BehaviorMetric, number>>
}

export interface UserProfile extends Record<string, unknown> {
  lenovoId: string
  account: string
  gender: string
  memberLevel: string
  memberGroup: string
  company: string
  registeredAt: string
  upgradedAt: string
  lastVisitedAt: string
  outbound: string
  boundStatus: string
  salesOwner: string
  industry: string
  region: string
  purchaseAmount: number
  contactAccurate: string
  keyContact: string
  sustainable: string
  score: number
  channel: string
  enterpriseScale: string
  industryAttribute: string
  socialSecurityCount: number
  salesItcode: string
  boundSalesAt: string
  reachStatus: string
  keyContactRole: string
  enterpriseTier: string
  enterpriseNature: string
  caBudget: number
  age: number
  litigationStatus: string
  behaviors: ProfileBehavior[]
}

export interface CustomOverview {
  id: string
  name: string
  filters: Partial<ProfileFilters>
  createdAt: string
}

export const CUSTOM_OVERVIEW_STORAGE_KEY = 'leaibot.userProfiles.customOverviews'

export const DEFAULT_PROFILE_FILTERS: ProfileFilters = {
  startDate: '',
  endDate: '',
  channel: '全部',
  memberGroup: '全部',
  memberLevel: '全部',
  boundStatus: '全部',
  groupLogic: 'and',
  attributeRules: [],
  behaviorRules: []
}

const behavior = (date: string, target: string, keyword: string, count: number): ProfileBehavior => ({
  date,
  action: '页面浏览',
  target,
  keyword,
  url: target === '产品详情页' ? `/product/${keyword.toLowerCase().replace(/\s+/g, '-')}` : `/solution/${keyword.toLowerCase().replace(/\s+/g, '-')}`,
  count,
  kind: 'pageView',
  dimensions: { url: target === '产品详情页' ? `/product/${keyword.toLowerCase().replace(/\s+/g, '-')}` : `/solution/${keyword.toLowerCase().replace(/\s+/g, '-')}` },
  metrics: { count }
})

const behaviorEvent = (
  date: string,
  kind: BehaviorAction,
  action: string,
  dimensions: ProfileBehavior['dimensions'],
  metrics: ProfileBehavior['metrics']
): ProfileBehavior => ({
  date, kind, action, dimensions, metrics,
  target: Object.values(dimensions)[0] || '', keyword: Object.values(dimensions)[0] || '', url: dimensions.url || '',
  count: metrics.count || 0
})

export const USER_PROFILES: UserProfile[] = [
  { lenovoId: 'DEMO-LENOVO-001', account: '138****0001', gender: '男', memberLevel: '金卡会员', memberGroup: '企业采购组', company: '演示企业01', registeredAt: '2026-01-05', upgradedAt: '2026-08-12', lastVisitedAt: '2026-12-01 09:42', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售01', industry: '智能制造', region: '江苏省', purchaseAmount: 1540600, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 92, channel: '官网注册', enterpriseScale: 'B4', industryAttribute: '制造业', socialSecurityCount: 320, salesItcode: 'demo-s01', boundSalesAt: '2026-08-12', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要价值用户', enterpriseNature: '民企', caBudget: 1800000, age: 38, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-28', '产品详情页', 'ThinkPad', 4)] },
  { lenovoId: 'DEMO-LENOVO-002', account: 'demo-user02@example.test', gender: '女', memberLevel: '银卡会员', memberGroup: '企业采购组', company: '演示企业02', registeredAt: '2026-02-18', upgradedAt: '2026-09-03', lastVisitedAt: '2026-11-30 14:16', outbound: '未呼', boundStatus: '已绑定', salesOwner: '演示销售02', industry: '金融', region: '北京市', purchaseAmount: 865400, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 88, channel: '销售邀请', enterpriseScale: 'B5', industryAttribute: '服务业', socialSecurityCount: 1200, salesItcode: 'demo-s02', boundSalesAt: '2026-09-03', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要保持用户', enterpriseNature: '国企', caBudget: 2500000, age: 42, litigationStatus: '有诉讼', behaviors: [behavior('2026-11-20', '解决方案页', '金融行业方案', 3)] },
  { lenovoId: 'DEMO-LENOVO-003', account: 'demo-user03', gender: '男', memberLevel: '普通会员', memberGroup: '渠道会员组', company: '演示企业03', registeredAt: '2026-03-22', upgradedAt: '—', lastVisitedAt: '2026-11-29 10:08', outbound: '已呼', boundStatus: '未绑定', salesOwner: '—', industry: '通信', region: '广东省', purchaseAmount: 86270, contactAccurate: '不准确', keyContact: '否', sustainable: '是', score: 71, channel: '活动注册', enterpriseScale: 'B3', industryAttribute: '服务业', socialSecurityCount: 86, salesItcode: '', boundSalesAt: '', reachStatus: '未触达', keyContactRole: '非关键人', enterpriseTier: '重要发展用户', enterpriseNature: '初创公司', caBudget: 300000, age: 29, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-18', '产品详情页', 'ThinkCentre', 2)] },
  { lenovoId: 'DEMO-LENOVO-004', account: 'demo-user04@example.test', gender: '女', memberLevel: '金卡会员', memberGroup: '企业采购组', company: '演示企业04', registeredAt: '2026-04-11', upgradedAt: '2026-10-08', lastVisitedAt: '2026-12-01 08:31', outbound: '未呼', boundStatus: '已绑定', salesOwner: '演示销售04', industry: '教育', region: '四川省', purchaseAmount: 320600, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 86, channel: '官网注册', enterpriseScale: 'B4', industryAttribute: '服务业', socialSecurityCount: 420, salesItcode: 'demo-s04', boundSalesAt: '2026-10-08', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要价值用户', enterpriseNature: '事业单位', caBudget: 900000, age: 35, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-25', '解决方案页', '教育行业方案', 5)] },
  { lenovoId: 'DEMO-LENOVO-005', account: 'demo-user05', gender: '男', memberLevel: '银卡会员', memberGroup: '企业采购组', company: '演示企业05', registeredAt: '2026-05-09', upgradedAt: '2026-09-19', lastVisitedAt: '2026-11-27 16:50', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售05', industry: '能源', region: '上海市', purchaseAmount: 680000, contactAccurate: '准确', keyContact: '否', sustainable: '是', score: 82, channel: '销售邀请', enterpriseScale: 'B4', industryAttribute: '制造业', socialSecurityCount: 860, salesItcode: 'demo-s05', boundSalesAt: '2026-09-19', reachStatus: '已触达', keyContactRole: '非关键人', enterpriseTier: '重要保持用户', enterpriseNature: '民企', caBudget: 1500000, age: 45, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-22', '产品详情页', 'ThinkStation', 3)] },
  { lenovoId: 'DEMO-LENOVO-006', account: 'demo-user06@example.test', gender: '女', memberLevel: '普通会员', memberGroup: '个人会员组', company: '演示企业06', registeredAt: '2026-06-15', upgradedAt: '—', lastVisitedAt: '2026-11-21 12:06', outbound: '未呼', boundStatus: '未绑定', salesOwner: '—', industry: '其他', region: '浙江省', purchaseAmount: 12999, contactAccurate: '不准确', keyContact: '否', sustainable: '否', score: 48, channel: '官网注册', enterpriseScale: 'B3', industryAttribute: '其他', socialSecurityCount: 2, salesItcode: '', boundSalesAt: '', reachStatus: '未触达', keyContactRole: '非关键人', enterpriseTier: '一般价值用户', enterpriseNature: '初创公司', caBudget: 80000, age: 27, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-17', '产品详情页', 'Yoga', 1)] },
  { lenovoId: 'DEMO-LENOVO-007', account: 'demo-user07', gender: '男', memberLevel: '金卡会员', memberGroup: '企业采购组', company: '演示企业07', registeredAt: '2026-07-03', upgradedAt: '2026-10-21', lastVisitedAt: '2026-11-30 18:12', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售07', industry: '医疗', region: '湖北省', purchaseAmount: 990800, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 94, channel: '活动注册', enterpriseScale: 'B5', industryAttribute: '制造业', socialSecurityCount: 760, salesItcode: 'demo-s07', boundSalesAt: '2026-10-21', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要价值用户', enterpriseNature: '专精特新', caBudget: 2200000, age: 40, litigationStatus: '有诉讼', behaviors: [behavior('2026-11-29', '解决方案页', '医疗行业方案', 4)] },
  { lenovoId: 'DEMO-LENOVO-008', account: 'demo-user08', gender: '女', memberLevel: '银卡会员', memberGroup: '渠道会员组', company: '演示企业08', registeredAt: '2026-08-26', upgradedAt: '2026-11-02', lastVisitedAt: '2026-11-28 15:37', outbound: '未呼', boundStatus: '已绑定', salesOwner: '演示销售08', industry: '软件服务', region: '陕西省', purchaseAmount: 215600, contactAccurate: '准确', keyContact: '否', sustainable: '是', score: 78, channel: '销售邀请', enterpriseScale: 'B3', industryAttribute: '服务业', socialSecurityCount: 180, salesItcode: 'demo-s08', boundSalesAt: '2026-11-02', reachStatus: '已触达', keyContactRole: '非关键人', enterpriseTier: '重要发展用户', enterpriseNature: '外企', caBudget: 600000, age: 30, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-24', '产品详情页', 'ThinkBook', 3)] },
  { lenovoId: 'DEMO-LENOVO-009', account: 'demo-user09', gender: '女', memberLevel: '黄金会员', memberGroup: '企业采购组', company: '演示企业09', registeredAt: '2026-01-18', upgradedAt: '2026-07-16', lastVisitedAt: '2026-12-03 09:18', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售09', industry: '制造业', region: '江苏省', purchaseAmount: 1268000, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 91, channel: '销售邀请', enterpriseScale: 'B5', industryAttribute: '制造业', socialSecurityCount: 680, salesItcode: 'demo-s09', boundSalesAt: '2026-07-16', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要价值用户', enterpriseNature: '专精特新', caBudget: 2800000, age: 36, litigationStatus: '无诉讼', behaviors: [behavior('2026-12-02', '产品详情页', 'ThinkPad P 系列', 6)] },
  { lenovoId: 'DEMO-LENOVO-010', account: 'demo-user10@example.test', gender: '男', memberLevel: '白银会员', memberGroup: '渠道会员组', company: '演示企业10', registeredAt: '2026-02-06', upgradedAt: '—', lastVisitedAt: '2026-11-26 13:20', outbound: '未呼', boundStatus: '未绑定', salesOwner: '—', industry: '零售业', region: '广东省', purchaseAmount: 98600, contactAccurate: '不准确', keyContact: '否', sustainable: '是', score: 63, channel: '活动注册', enterpriseScale: 'B3', industryAttribute: '零售业', socialSecurityCount: 48, salesItcode: '', boundSalesAt: '', reachStatus: '未触达', keyContactRole: '非关键人', enterpriseTier: '一般价值用户', enterpriseNature: '民企', caBudget: 260000, age: 31, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-26', '产品详情页', 'ThinkBook 14', 2)] },
  { lenovoId: 'DEMO-LENOVO-011', account: 'demo-user11', gender: '女', memberLevel: '钻石会员', memberGroup: '企业采购组', company: '演示企业11', registeredAt: '2026-02-27', upgradedAt: '2026-08-22', lastVisitedAt: '2026-12-04 16:36', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售11', industry: '物流运输', region: '湖北省', purchaseAmount: 2180000, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 96, channel: '官网注册', enterpriseScale: 'B5', industryAttribute: '服务业', socialSecurityCount: 1450, salesItcode: 'demo-s11', boundSalesAt: '2026-08-22', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要价值用户', enterpriseNature: '国企', caBudget: 4200000, age: 44, litigationStatus: '有诉讼', behaviors: [behavior('2026-12-04', '解决方案页', '智慧物流解决方案', 7)] },
  { lenovoId: 'DEMO-LENOVO-012', account: 'demo-user12@example.test', gender: '女', memberLevel: '黄金会员', memberGroup: '个人会员组', company: '演示企业12', registeredAt: '2026-03-14', upgradedAt: '2026-10-10', lastVisitedAt: '2026-12-02 20:15', outbound: '未呼', boundStatus: '未绑定', salesOwner: '—', industry: '文化创意', region: '浙江省', purchaseAmount: 186000, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 80, channel: '官网注册', enterpriseScale: 'B3', industryAttribute: '服务业', socialSecurityCount: 12, salesItcode: '', boundSalesAt: '', reachStatus: '未触达', keyContactRole: '关键人', enterpriseTier: '重要发展用户', enterpriseNature: '初创公司', caBudget: 450000, age: 28, litigationStatus: '无诉讼', behaviors: [behavior('2026-12-02', '产品详情页', 'Yoga Pro', 4)] },
  { lenovoId: 'DEMO-LENOVO-013', account: 'demo-user13', gender: '男', memberLevel: '白银会员', memberGroup: '企业采购组', company: '演示企业13', registeredAt: '2026-04-02', upgradedAt: '—', lastVisitedAt: '2026-11-19 11:24', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售13', industry: '食品加工', region: '江苏省', purchaseAmount: 356800, contactAccurate: '准确', keyContact: '否', sustainable: '是', score: 72, channel: '活动注册', enterpriseScale: 'B4', industryAttribute: '制造业', socialSecurityCount: 260, salesItcode: 'demo-s13', boundSalesAt: '2026-09-11', reachStatus: '已触达', keyContactRole: '非关键人', enterpriseTier: '重要保持用户', enterpriseNature: '民企', caBudget: 780000, age: 39, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-19', '解决方案页', '生产数字化方案', 3)] },
  { lenovoId: 'DEMO-LENOVO-014', account: 'demo-user14', gender: '女', memberLevel: '钻石会员', memberGroup: '企业采购组', company: '演示企业14', registeredAt: '2026-04-24', upgradedAt: '2026-09-28', lastVisitedAt: '2026-12-01 14:48', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售14', industry: '生物医药', region: '四川省', purchaseAmount: 1765000, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 93, channel: '销售邀请', enterpriseScale: 'B4', industryAttribute: '服务业', socialSecurityCount: 530, salesItcode: 'demo-s14', boundSalesAt: '2026-09-28', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要价值用户', enterpriseNature: '事业单位', caBudget: 3100000, age: 41, litigationStatus: '无诉讼', behaviors: [behavior('2026-12-01', '产品详情页', 'ThinkStation P 系列', 5)] },
  { lenovoId: 'DEMO-LENOVO-015', account: 'demo-user15@example.test', gender: '男', memberLevel: '黄金会员', memberGroup: '渠道会员组', company: '演示企业15', registeredAt: '2026-05-17', upgradedAt: '2026-11-06', lastVisitedAt: '2026-11-30 17:42', outbound: '未呼', boundStatus: '已绑定', salesOwner: '演示销售15', industry: '云计算', region: '北京市', purchaseAmount: 748900, contactAccurate: '准确', keyContact: '否', sustainable: '是', score: 84, channel: '官网注册', enterpriseScale: 'B4', industryAttribute: '服务业', socialSecurityCount: 310, salesItcode: 'demo-s15', boundSalesAt: '2026-11-06', reachStatus: '已触达', keyContactRole: '非关键人', enterpriseTier: '重要保持用户', enterpriseNature: '外企', caBudget: 1300000, age: 37, litigationStatus: '有诉讼', behaviors: [behavior('2026-11-30', '解决方案页', '混合云解决方案', 4)] },
  { lenovoId: 'DEMO-LENOVO-016', account: 'demo-user16', gender: '女', memberLevel: '白银会员', memberGroup: '个人会员组', company: '演示企业16', registeredAt: '2026-06-08', upgradedAt: '—', lastVisitedAt: '2026-11-15 08:52', outbound: '未呼', boundStatus: '未绑定', salesOwner: '—', industry: '餐饮业', region: '浙江省', purchaseAmount: 38600, contactAccurate: '不准确', keyContact: '否', sustainable: '否', score: 45, channel: '活动注册', enterpriseScale: 'B3', industryAttribute: '餐饮业', socialSecurityCount: 8, salesItcode: '', boundSalesAt: '', reachStatus: '未触达', keyContactRole: '非关键人', enterpriseTier: '一般价值用户', enterpriseNature: '初创公司', caBudget: 120000, age: 26, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-15', '产品详情页', '扬天台式机', 1)] },
  { lenovoId: 'DEMO-LENOVO-017', account: 'demo-user17', gender: '男', memberLevel: '钻石会员', memberGroup: '企业采购组', company: '演示企业17', registeredAt: '2026-07-12', upgradedAt: '2026-10-18', lastVisitedAt: '2026-12-03 18:05', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售17', industry: '基础设施', region: '北京市', purchaseAmount: 2650000, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 98, channel: '销售邀请', enterpriseScale: 'B5', industryAttribute: '服务业', socialSecurityCount: 2380, salesItcode: 'demo-s17', boundSalesAt: '2026-10-18', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要价值用户', enterpriseNature: '国企', caBudget: 5600000, age: 46, litigationStatus: '有诉讼', behaviors: [behavior('2026-12-03', '解决方案页', '智慧交通解决方案', 8)] },
  { lenovoId: 'DEMO-LENOVO-018', account: 'demo-user18@example.test', gender: '女', memberLevel: '黄金会员', memberGroup: '渠道会员组', company: '演示企业18', registeredAt: '2026-08-05', upgradedAt: '2026-11-23', lastVisitedAt: '2026-12-02 10:33', outbound: '已呼', boundStatus: '已绑定', salesOwner: '演示销售18', industry: '教育科技', region: '广东省', purchaseAmount: 512300, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 87, channel: '活动注册', enterpriseScale: 'B4', industryAttribute: '服务业', socialSecurityCount: 195, salesItcode: 'demo-s18', boundSalesAt: '2026-11-23', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要发展用户', enterpriseNature: '民企', caBudget: 980000, age: 34, litigationStatus: '无诉讼', behaviors: [behavior('2026-12-02', '解决方案页', '智慧教室解决方案', 5)] },
  { lenovoId: 'DEMO-LENOVO-019', account: 'demo-user19', gender: '男', memberLevel: '白银会员', memberGroup: '企业采购组', company: '演示企业19', registeredAt: '2026-09-09', upgradedAt: '—', lastVisitedAt: '2026-11-23 09:47', outbound: '已呼', boundStatus: '未绑定', salesOwner: '—', industry: '新能源', region: '陕西省', purchaseAmount: 274500, contactAccurate: '不准确', keyContact: '否', sustainable: '是', score: 68, channel: '官网注册', enterpriseScale: 'B4', industryAttribute: '制造业', socialSecurityCount: 340, salesItcode: '', boundSalesAt: '', reachStatus: '未触达', keyContactRole: '非关键人', enterpriseTier: '一般价值用户', enterpriseNature: '民企', caBudget: 850000, age: 33, litigationStatus: '无诉讼', behaviors: [behavior('2026-11-23', '产品详情页', 'ThinkCentre Neo', 2)] },
  { lenovoId: 'DEMO-LENOVO-020', account: 'demo-user20', gender: '女', memberLevel: '钻石会员', memberGroup: '渠道会员组', company: '演示企业20', registeredAt: '2026-10-16', upgradedAt: '2026-11-29', lastVisitedAt: '2026-12-04 12:28', outbound: '未呼', boundStatus: '已绑定', salesOwner: '演示销售20', industry: '文化旅游', region: '广东省', purchaseAmount: 1326000, contactAccurate: '准确', keyContact: '是', sustainable: '是', score: 90, channel: '活动注册', enterpriseScale: 'B5', industryAttribute: '服务业', socialSecurityCount: 720, salesItcode: 'demo-s20', boundSalesAt: '2026-11-29', reachStatus: '已触达', keyContactRole: '关键人', enterpriseTier: '重要保持用户', enterpriseNature: '国企', caBudget: 2400000, age: 40, litigationStatus: '无诉讼', behaviors: [behavior('2026-12-04', '解决方案页', '智慧文旅解决方案', 6)] }
]

const MEMBER_LEVEL_MIGRATION: Record<string, string> = {
  普通会员: '白银会员',
  银卡会员: '黄金会员',
  金卡会员: '钻石会员'
}

USER_PROFILES.forEach(profile => {
  profile.memberLevel = MEMBER_LEVEL_MIGRATION[profile.memberLevel] || profile.memberLevel
  profile.behaviors.push(behaviorEvent('2026-11-28', 'orderAmount', '累计下单金额', {}, { amount: profile.purchaseAmount }))
})

USER_PROFILES[0].behaviors.push(
  behaviorEvent('2026-11-28', 'productDetailView', '商详浏览', { productGroup: 'ThinkPad 产品组', fa: '笔记本 FA', productCode: 'TP-X1-CARBON' }, { count: 3 }),
  behaviorEvent('2026-11-28', 'addToCart', '加购', { productGroup: 'ThinkPad 产品组', fa: '笔记本 FA', productCode: 'TP-X1-CARBON' }, { count: 2 }),
  behaviorEvent('2026-11-28', 'orderCount', '下单次数', { productGroup: 'ThinkPad 产品组', fa: '笔记本 FA', productCode: 'TP-X1-CARBON' }, { count: 3 }),
  behaviorEvent('2026-11-28', 'customerService', '咨询客服', { serviceQueue: '企业购售前队列' }, { count: 2 }),
  behaviorEvent('2026-11-28', 'pointsExchange', '积分兑换', {}, { count: 5 }),
  behaviorEvent('2026-11-28', 'couponClaim', '优惠券领取', { couponId: 'COUPON-100', couponName: '企业购满减券', activityName: '年终采购季' }, { count: 2 }),
  behaviorEvent('2026-11-28', 'search', '搜索', { searchKeyword: 'ThinkPad X1' }, { count: 4 }),
  behaviorEvent('2026-11-28', 'outboundCall', '外呼', {}, { duration: 120 }),
  behaviorEvent('2026-11-28', 'login', '登录', {}, { count: 8 }),
  behaviorEvent('2026-11-28', 'leadForm', '留资', { formName: '企业采购咨询' }, { count: 2 }),
  behaviorEvent('2026-11-28', 'lexiangConsult', '咨询乐享', {}, { count: 3 })
)

export function createDefaultProfileFilters(): ProfileFilters {
  return { ...DEFAULT_PROFILE_FILTERS, attributeRules: [], behaviorRules: [] }
}

const hasAttributeValue = (value: unknown) => value !== null && value !== undefined && value !== '' && value !== '—'
const isoDate = (value: unknown) => String(value ?? '').slice(0, 10)

function dateOffset(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

function resolveDateRange(rule: AttributeRule, today: string) {
  if (rule.valueMode === 'range') return { start: rule.value, end: rule.valueEnd }
  if (rule.valueMode === 'last7Days') return { start: dateOffset(today, -6), end: today }
  if (rule.valueMode === 'last30Days') return { start: dateOffset(today, -29), end: today }
  if (rule.valueMode === 'lastYear') return { start: dateOffset(today, -364), end: today }
  if (rule.valueMode === 'allTime') return { start: '', end: today }
  if (rule.valueMode === 'pastDays') return { start: dateOffset(today, -(Number(rule.value) - 1)), end: today }
  return { start: rule.value, end: rule.value }
}

function validateAttributeRule(rule: AttributeRule) {
  const definition = getAttributeDefinition(rule.field)
  if (rule.operator === 'empty' || rule.operator === 'notEmpty') return ''
  if (definition.valueType === 'integer') {
    const start = Number(rule.value)
    if (!Number.isInteger(start) || start <= 1) return `${definition.label}请输入大于 1 的整数。`
    if (rule.operator === 'between') {
      const end = Number(rule.valueEnd)
      if (!Number.isInteger(end) || end <= 1) return `${definition.label}请输入大于 1 的整数。`
      if (start > end) return `${definition.label}区间起始值不能大于结束值。`
    }
  }
  if (definition.valueType === 'date') {
    if (rule.valueMode === 'pastDays') {
      const days = Number(rule.value)
      if (!Number.isInteger(days) || days < 1) return `${definition.label}过去天数请输入正整数。`
    } else if (rule.valueMode === 'range') {
      if (!rule.value && !rule.valueEnd) return `${definition.label}请选择日期区间。`
      if (rule.value && rule.valueEnd && rule.value > rule.valueEnd) return `${definition.label}开始日期不能晚于结束日期。`
    } else if (!['last7Days', 'last30Days', 'lastYear', 'allTime'].includes(rule.valueMode) && !rule.value) {
      return `${definition.label}请选择日期。`
    }
  }
  return ''
}

function matchesAttribute(profile: UserProfile, rule: AttributeRule, today: string) {
  const actual = profile[rule.field]
  if (rule.operator === 'empty') return !hasAttributeValue(actual)
  if (rule.operator === 'notEmpty') return hasAttributeValue(actual)
  const definition = getAttributeDefinition(rule.field)
  if (definition.valueType === 'date') {
    const date = isoDate(actual)
    const range = resolveDateRange(rule, today)
    const within = (!range.start || date >= range.start) && (!range.end || date <= range.end)
    return rule.operator === 'notEquals' ? !within : within
  }
  if (definition.valueType === 'integer') {
    const value = Number(actual)
    const start = Number(rule.value)
    const end = Number(rule.valueEnd)
    if (rule.operator === 'notEquals') return value !== start
    if (rule.operator === 'gt') return value > start
    if (rule.operator === 'gte') return value >= start
    if (rule.operator === 'lt') return value < start
    if (rule.operator === 'lte') return value <= start
    if (rule.operator === 'between') return value >= start && value <= end
    return value === start
  }
  const text = String(actual ?? '')
  return rule.operator === 'notEquals' ? text !== rule.value : text === rule.value
}

function resolveBehaviorDateRange(rule: BehaviorRule, today: string) {
  if (rule.dateMode === 'range') return { start: rule.dateValue, end: rule.dateEnd }
  if (rule.dateMode === 'last7Days') return { start: dateOffset(today, -6), end: today }
  if (rule.dateMode === 'last30Days') return { start: dateOffset(today, -29), end: today }
  if (rule.dateMode === 'lastYear') return { start: dateOffset(today, -364), end: today }
  if (rule.dateMode === 'allTime') return { start: '', end: today }
  if (rule.dateMode === 'pastDays') return { start: dateOffset(today, -(Number(rule.dateValue) - 1)), end: today }
  return { start: rule.dateValue, end: rule.dateValue }
}

function validateBehaviorRule(rule: BehaviorRule) {
  const definition = getBehaviorDefinition(rule.action)
  if (rule.dateMode === 'pastDays') {
    const days = Number(rule.dateValue)
    if (!Number.isInteger(days) || days < 1) return '用户行为过去天数请输入正整数。'
  } else if (rule.dateMode === 'range') {
    if (!rule.dateValue && !rule.dateEnd) return '用户行为请选择日期区间。'
    if (rule.dateValue && rule.dateEnd && rule.dateValue > rule.dateEnd) return '用户行为开始日期不能晚于结束日期。'
  } else if (!['last7Days', 'last30Days', 'lastYear', 'allTime'].includes(rule.dateMode) && !rule.dateValue) {
    return '用户行为请选择日期。'
  }
  if (definition.dimensions.length && !rule.legacyTarget && (!rule.dimension || !rule.dimensionValue.trim())) {
    return `${definition.label}请输入${getBehaviorDimensionDefinition(rule.action, rule.dimension)?.label || '筛选变量'}。`
  }
  const start = Number(rule.metricValue)
  if (!Number.isInteger(start) || start <= 1) return `${definition.label}${definition.metricLabel}请输入大于 1 的整数。`
  if (rule.metricOperator === 'between') {
    const end = Number(rule.metricValueEnd)
    if (!Number.isInteger(end) || end <= 1) return `${definition.label}${definition.metricLabel}请输入大于 1 的整数。`
    if (start > end) return `${definition.label}${definition.metricLabel}区间起始值不能大于结束值。`
  }
  return ''
}

function matchesBehavior(profile: UserProfile, rule: BehaviorRule, today: string) {
  const definition = getBehaviorDefinition(rule.action)
  const range = resolveBehaviorDateRange(rule, today)
  const metricValue = profile.behaviors
    .filter(item => (!range.start || item.date >= range.start) && (!range.end || item.date <= range.end))
    .filter(item => item.kind === rule.action)
    .filter(item => !rule.legacyTarget || item.target === rule.legacyTarget)
    .filter(item => {
      if (!rule.dimension) return true
      const actual = item.dimensions[rule.dimension] || ''
      return rule.dimensionOperator === 'notEquals' ? actual !== rule.dimensionValue : actual === rule.dimensionValue
    })
    .reduce((total, item) => total + Number(item.metrics[definition.metric] || 0), 0)
  const start = Number(rule.metricValue)
  const end = Number(rule.metricValueEnd)
  if (rule.metricOperator === 'neq') return metricValue !== start
  if (rule.metricOperator === 'gt') return metricValue > start
  if (rule.metricOperator === 'gte') return metricValue >= start
  if (rule.metricOperator === 'lt') return metricValue < start
  if (rule.metricOperator === 'lte') return metricValue <= start
  if (rule.metricOperator === 'between') return metricValue >= start && metricValue <= end
  return metricValue === start
}

function evaluateRules<T extends { connector: RuleConnector }>(rules: T[], evaluate: (rule: T) => boolean) {
  if (!rules.length) return null
  return rules.reduce<boolean>((result, rule, index) => {
    const current = evaluate(rule)
    if (index === 0) return current
    return rule.connector === 'or' ? result || current : result && current
  }, true)
}

function normalizeFilters(filters?: Partial<ProfileFilters>): ProfileFilters {
  return {
    ...createDefaultProfileFilters(),
    ...filters,
    attributeRules: filters?.attributeRules ? filters.attributeRules.map(normalizeAttributeRule).filter((rule): rule is AttributeRule => Boolean(rule)) : [],
    behaviorRules: filters?.behaviorRules ? filters.behaviorRules.map(normalizeBehaviorRule).filter((rule): rule is BehaviorRule => Boolean(rule)) : []
  }
}

export function queryUserProfiles(options: { filters?: Partial<ProfileFilters>; page?: number; pageSize?: number; today?: string } = {}) {
  const filters = normalizeFilters(options.filters)
  const pageSize = Math.max(1, Number(options.pageSize || 10))
  const page = Math.max(1, Number(options.page || 1))
  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
    return { items: [] as UserProfile[], total: 0, page: 1, pageSize, error: '开始日期不能晚于结束日期。' }
  }
  const attributeError = filters.attributeRules.map(validateAttributeRule).find(Boolean)
  if (attributeError) return { items: [] as UserProfile[], total: 0, page: 1, pageSize, error: attributeError }
  const today = options.today || new Date().toISOString().slice(0, 10)
  const behaviorError = filters.behaviorRules.map(validateBehaviorRule).find(Boolean)
  if (behaviorError) return { items: [] as UserProfile[], total: 0, page: 1, pageSize, error: behaviorError }

  const rows = USER_PROFILES.filter(profile => {
    const baseMatch = (!filters.startDate || profile.registeredAt >= filters.startDate)
      && (!filters.endDate || profile.registeredAt <= filters.endDate)
      && (filters.channel === '全部' || profile.channel === filters.channel)
      && (filters.memberGroup === '全部' || profile.memberGroup === filters.memberGroup)
      && (filters.memberLevel === '全部' || profile.memberLevel === filters.memberLevel)
      && (filters.boundStatus === '全部' || profile.boundStatus === filters.boundStatus)
    if (!baseMatch) return false
    const attributeMatch = evaluateRules(filters.attributeRules, rule => matchesAttribute(profile, rule, today))
    const behaviorMatch = evaluateRules(filters.behaviorRules, rule => matchesBehavior(profile, rule, today))
    if (attributeMatch === null) return behaviorMatch ?? true
    if (behaviorMatch === null) return attributeMatch
    return filters.groupLogic === 'or' ? attributeMatch || behaviorMatch : attributeMatch && behaviorMatch
  })

  const maxPage = Math.max(1, Math.ceil(rows.length / pageSize))
  const currentPage = Math.min(page, maxPage)
  const start = (currentPage - 1) * pageSize
  return { items: rows.slice(start, start + pageSize), total: rows.length, page: currentPage, pageSize, error: '' }
}

export function summarizeUserProfiles(rows: UserProfile[]) {
  return {
    total: rows.length,
    enterpriseMembers: rows.filter(row => row.memberGroup === '企业采购组').length,
    boundMembers: rows.filter(row => row.boundStatus === '已绑定').length,
    keyContacts: rows.filter(row => row.keyContact === '是').length
  }
}

const csvValue = (value: unknown) => {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function serializeUserProfilesCsv(rows: UserProfile[]) {
  const columns: Array<[keyof UserProfile, string]> = [
    ['lenovoId', 'Lenovo ID'], ['account', '账号'], ['memberLevel', '会员等级'], ['company', '所属企业'],
    ['registeredAt', '客户注册时间'], ['upgradedAt', '升级企业时间'], ['lastVisitedAt', '最后一次访问时间'],
    ['outbound', '是否外呼'], ['boundStatus', '是否绑定'], ['salesOwner', '绑定销售人员'], ['industry', '所属行业'],
    ['region', '所属地域'], ['purchaseAmount', '累计购买金额'], ['contactAccurate', '联系人是否准确'],
    ['keyContact', '是否为关键人'], ['sustainable', '是否可持续经营'], ['score', '打分']
  ]
  return [columns.map(([, label]) => label).join(','), ...rows.map(row => columns.map(([key]) => csvValue(row[key])).join(','))].join('\n')
}

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function loadCustomOverviews(storage: StorageLike): CustomOverview[] {
  try {
    const parsed = JSON.parse(storage.getItem(CUSTOM_OVERVIEW_STORAGE_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.map(item => ({
      ...item,
      filters: {
        ...(item?.filters || {}),
        ...(Array.isArray(item?.filters?.attributeRules)
          ? { attributeRules: item.filters.attributeRules.map(normalizeAttributeRule).filter((rule: AttributeRule | null): rule is AttributeRule => Boolean(rule)) }
          : {}),
        ...(Array.isArray(item?.filters?.behaviorRules)
          ? { behaviorRules: item.filters.behaviorRules.map(normalizeBehaviorRule).filter((rule: BehaviorRule | null): rule is BehaviorRule => Boolean(rule)) }
          : {})
      }
    })) : []
  } catch {
    return []
  }
}

export function saveCustomOverviews(storage: StorageLike, items: CustomOverview[]) {
  storage.setItem(CUSTOM_OVERVIEW_STORAGE_KEY, JSON.stringify(items))
}
