export const malls = ['联想商城', '聚享汇']
export const productTypes = ['笔记本(标准类型)', '平板(标准类型)', '台式机(标准类型)']
export const fa = '联想（上海）电子科技有限公司'
export const panels = ['A面', 'C面', '开机']
export const customTypes = ['喷绘', '刻字', '开机画面']
export const businessGroups = ['沃太', '恒合创投', 'ISG', '联想-企业购-ISG', '卓盛', '服务-百应', '联想-消费-笔记本', 'Think企业购', '(券)官网', '联想-消费-服务', 'SIOT', 'LenovoPc', '服务-消费', '社区', '联想-消费-台式机/显示器', 'Think', 'it', 'B2B', '联想-企业购-B2B', '擎睿', '服务-来酷', '选件', '福禄网络', '会员中心', '显示器', 'Think商城', '联想-消费-moto手机', '联想-消费-智能iot/选件', '官网-会员', '服务', '手机', '官网', '百益联']

export interface SourceProduct {
  code: string
  material: string
  name: string
  mall: string
  print: string
  fa?: string
  category?: string
  group?: string
}

export interface CustomProduct extends SourceProduct {
  id: string
  status: '新建' | '启用' | '停用'
  panel: string
  kind: string
  category: string
  tabText: string
  price: string
  activityPrice: string
  groups: string[]
  created: string
}

export interface ModelRecord {
  id: string
  type: string
  name: string
  description: string
  sort: string
  images: Record<string, File>
}

const pad = '联想小新Pad Pro 13英寸3.5K护眼超清大屏'
const laptop = '联想小新14 酷睿版 14英寸轻薄笔记本电脑'

export const sourceProducts: SourceProduct[] = [
  { code: '1047274', category: productTypes[0], group: '笔记本产品组', name: '定制款 联想笔记本电脑慧天X5 14英寸轻薄商务本', material: 'CD-X3-14 i5', mall: malls[0], print: '官方' },
  { code: '1050598', group: '手机产品组', name: '联想moto g100s 8+128 陨黑', material: 'PBAG0000CN', mall: malls[0], print: '官方' },
  { code: '1040967', category: productTypes[2], group: '工作站产品组', name: '定制款 联想ThinkStation K-C4 Ultra5-225/16G', material: 'LSTDTSKC3I5', mall: malls[0], print: '官方' },
  { code: '1058454', category: productTypes[0], group: '小新笔记本产品组', name: laptop, material: '83HR000ACD', mall: malls[0], print: '官方' },
  { code: '1054369', category: productTypes[1], group: '平板产品组', name: pad, material: 'ZAH50009CN', mall: malls[1], print: '官方' },
  { code: 'POC-1053745', category: productTypes[0], group: 'ThinkPad产品组', name: 'ThinkPad X1 Carbon Aura 2026', material: '', mall: malls[0], print: '官方' }
].map(row => ({ ...row, fa }))

export const initialProducts: CustomProduct[] = [
  ['121178', '1054369', 'ZAH50009CN', '官方', 'A面', '喷印(含镭雕)', '299'],
  ['121175', '1054361', 'ZAH50008CN', '官方+自定义+ai', 'A面', '喷印(含镭雕)', '299'],
  ['121179', '1054374', 'ZAH50001CN', '官方+自定义+ai', 'A面', '喷印(含镭雕)', '299'],
  ['121174', '1058454', '83HR000ACD', '官方', 'A面', '喷印(含镭雕)', '299'],
  ['121173', '1058454', '83HR000ACD', '刻字', 'C面', '刻字', '199']
].map(([id, code, material, print, panel, kind, price], index) => ({
  id, code, material, print, panel, kind, price,
  name: index < 3 ? pad : laptop,
  mall: index < 3 ? malls[1] : malls[0],
  status: index < 3 ? '新建' : '启用',
  category: productTypes[index < 3 ? 1 : 0],
  tabText: '', activityPrice: '0', groups: [],
  created: index < 3 ? '2026-11-03' : '2026-10-30'
}))

export const initialModels: ModelRecord[] = [
  ['ThinkPad S2', '38'], ['ThinkBook16P', '30'], ['ThinkPad P1416S', '31'], ['7000系列-2025', '27'],
  ['X1_2_in_1', '35'], ['T142025', '32'], ['ThinkPad E14162025', '41'], ['ThinkPad_x13', '37'],
  ['ThinkBook X 2026', '100062'], ['X91415hui', '33']
].map(([name, id]) => ({ name, id, description: name, type: productTypes[0], sort: '1', images: {} }))

export const modelFiles = [
  { key: 'base', helper: '用于「我的定制」中展示机型。', label: '机型底图', limit: 1, required: true, group: '基础资料' },
  { key: 'a', helper: '建议上传 JPEG 底图。', label: 'A 面底图', limit: 1, required: false, group: 'A 面喷绘模板' },
  { key: 'aLogo', helper: '上传带透明背景的 A 面 LOGO。', label: 'A 面 LOGO', limit: 1, required: false, group: 'A 面喷绘模板' },
  { key: 'aOther', helper: '标出 A 面其他不可喷绘区域。', label: 'A 面其他不可喷绘区域', limit: 1, required: false, group: 'A 面喷绘模板' },
  { key: 'c', helper: '建议上传 JPEG 底图。', label: 'C 面底图', limit: 1, required: false, group: 'C 面模板' },
  { key: 'camera', helper: '标出摄像头及其下方不可喷绘区域。', label: '摄像头边栏', limit: 3, required: false, group: '平板背面模型' },
  { key: 'tabletLogo', helper: '标出背面金属 LOGO 和右侧不可喷绘区域。', label: '平板背面 LOGO', limit: 3, required: false, group: '平板背面模型' },
  { key: 'tabletBase', helper: '展示平板背面的可喷绘区域。', label: '平板底图', limit: 3, required: true, group: '平板背面模型' },
  { key: 'boot', helper: '用于展示开机画面的机型外观。', label: '开机画面机型底图', limit: 1, required: false, group: '开机画面' },
  { key: 'screen', helper: '用于展示其他屏幕画面。', label: '其他屏幕图', limit: 1, required: false, group: '开机画面' }
]

export function newCatalogCode(prefix: string) {
  return prefix + '-' + crypto.randomUUID().slice(0, 8).toUpperCase()
}

export const amountPattern = /^\d+(\.\d{1,2})?$/
