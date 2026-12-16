import coverExample from '@/assets/government-custom-order/a-cover.jpg'
import bootExample from '@/assets/government-custom-order/boot-screen.jpg'
import engravingExample from '@/assets/government-custom-order/c-engraving.jpg'

import { fa, type CustomProduct } from '../private-customization/catalogData'

export type OrderProduct = { code: string; name: string; specs: string; price: number; fa?: string; group?: string }

export const orderProducts: OrderProduct[] = [
  { code: 'POC-1053744', name: 'ThinkPad X1 Carbon Aura 2026', specs: 'Ultra 5 / 16G / 512G', price: 11999, fa, group: 'ThinkPad产品组' },
  { code: 'POC-1053745', name: 'ThinkPad X1 Carbon Aura 2026', specs: 'Ultra 5 / 16G / 512G', price: 11999, fa, group: 'ThinkPad产品组' }
]

export const requiredProductFa = fa

export function maintainedOptions(code: string, records: CustomProduct[]) {
  const normalized = code.trim().toUpperCase().replace(/^POC-/, '')
  const result = new Set<OptionId>(normalized === '1053744' ? ['cover', 'boot', 'engrave'] : [])
  for (const row of records) {
    if (row.code.trim().toUpperCase().replace(/^POC-/, '') !== normalized) continue
    if (row.panel === 'A面' && row.kind.includes('喷')) result.add('cover')
    if (row.panel === 'C面' && row.kind.includes('刻')) result.add('engrave')
    if (row.panel === '开机' || row.kind.includes('开机')) result.add('boot')
  }
  return result
}

export const options = [
  { id: 'cover', label: 'A 面喷绘', description: '在机身 A 面展示企业标识', example: coverExample },
  { id: 'boot', label: '开机画面', description: '在开机画面展示企业品牌', example: bootExample },
  { id: 'engrave', label: 'C 面刻字', description: '在键盘掌托区镌刻企业文案', example: engravingExample }
] as const

export const fonts = [
  { label: '思源黑体', value: 'sans-serif' },
  { label: '小新黑体', value: 'system-ui' },
  { label: '小新潮酷', value: 'Impact, sans-serif' },
  { label: '联想手写', value: 'KaiTi, cursive' }
]

export type OptionId = typeof options[number]['id']
export type ImageOption = Exclude<OptionId, 'engrave'>
export type Position = { x: number; y: number }
export type Art = { name: string; url: string; position: Position }

export function validateEngraving(value: string) {
  const text = value.trim()
  if (!text) return '请填写刻字内容。'
  if (Array.from(text).length > 15) return '刻字内容最多 15 个字符。'
  if (!/^[\u4e00-\u9fa5A-Za-z0-9\s，。！？、,.!?'“”‘’"&·-]+$/.test(text) ||
      /(违法|赌博|色情|暴力|仇恨|恐怖|毒品|枪支)/.test(text)) {
    return '文案未通过示例校验，请修改后重试。'
  }
  return ''
}

export const money = (value: string | number) => Number(value).toLocaleString('zh-CN', {
  style: 'currency', currency: 'CNY'
})

const demoCustomer = { name: '示例集团有限公司', code: 'ENT-0001', type: '政教客户', status: '合作中' }

export function findCustomer(lenovoId: string) {
  return lenovoId.trim().toUpperCase() === 'DEMO-10001' ? demoCustomer : null
}

export function localDateTime(time: number) {
  const date = new Date(time)
  return new Date(time - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function validityError(start: string, end: string, now = Date.now()) {
  const beginsAt = new Date(start).getTime()
  const endsAt = new Date(end).getTime()
  if (!Number.isFinite(beginsAt) || !Number.isFinite(endsAt)) return '请设置页面开始和结束时间。'
  if (endsAt <= beginsAt) return '结束时间必须晚于开始时间。'
  if (endsAt <= now) return '结束时间必须晚于当前时间。'
  return ''
}

export function formatDateTime(value?: string) {
  return value ? new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).format(new Date(value)) : '—'
}
