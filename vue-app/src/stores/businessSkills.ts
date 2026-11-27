import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useAppStore } from './app'
import { useScenarioSkillPackagesStore } from './scenarioSkillPackages'
import { scenarioPublishedSnapshot } from '@/domain/scenarioSkillPackages.js'
import { createBusinessSkillPreferences } from '@/services/businessSkillPreferences'

export interface BusinessScenarioCard {
  packageId: string
  icon: string
  title: string
  desc: string
  tags: string[]
  creator: string
  usage: string
  enabled: boolean
  blockedReason: string
  canUse: boolean
}

export const useBusinessSkillsStore = defineStore('businessSkills', () => {
  const app = useAppStore()
  const scenario = useScenarioSkillPackagesStore()
  const preferences = createBusinessSkillPreferences()
  const revision = ref(0)
  const actor = () => ({ id: app.user || '', permissions: app.permissions })

  function cardFor(packageId: string): BusinessScenarioCard | undefined {
    const current = scenario.applicationPackage(packageId, { preferPublished: true })
    if (!current || !scenarioPublishedSnapshot(current)) return undefined
    const globalReason = current.status === 'disabled' ? '管理员已停用，需由管理员恢复。'
      : ['paused', 'degraded', 'upgrade_required'].includes(current.health?.status || '')
        ? current.health?.explanations.join('；') || '依赖待更新或已暂停，暂不可用。' : ''
    const eligibility = scenario.applicationEligibility(packageId, actor(), { preferPublished: true })
    const blockedReason = globalReason || (!eligibility.ok ? eligibility.reasons.join('；') : '')
    const enabled = Boolean(app.user && !blockedReason && preferences.read(app.user, packageId))
    return {
      packageId, icon: 'metrics', title: current.name, desc: current.description || '暂无场景描述',
      tags: [...new Set(current.steps.map(step => step.menu))], creator: current.ownerId,
      usage: current.version, enabled, blockedReason, canUse: enabled && !blockedReason
    }
  }
  const cards = computed(() => {
    void revision.value
    if (!app.user) return []
    return scenario.packages.map(item => cardFor(item.id)).filter((item): item is BusinessScenarioCard => Boolean(item))
  })
  function refresh() { revision.value += 1 }
  function setEnabled(packageId: string, enabled: boolean) {
    const current = cardFor(packageId)
    if (!current || !app.user) return { ok: false, reason: '场景技能包不可用，请刷新后重试。' }
    if (enabled && current.blockedReason) return { ok: false, reason: current.blockedReason }
    if (!preferences.write(app.user, packageId, enabled)) return { ok: false, reason: '未能保存个人启停设置，请检查浏览器存储权限后重试。' }
    refresh()
    return { ok: true, reason: '' }
  }
  function canUse(packageId: string) {
    const current = cardFor(packageId)
    return current?.canUse ? { ok: true, reason: '' }
      : { ok: false, reason: current?.blockedReason || '本账号已关闭此技能包，请在管理技能包中开启。' }
  }
  return { cards, refresh, setEnabled, canUse }
})
