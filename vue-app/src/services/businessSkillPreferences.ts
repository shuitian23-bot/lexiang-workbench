import { pocLocalStorage } from './pocStorage'

export const BUSINESS_SKILL_PREFERENCE_PREFIX = 'leaibot:business-scenario-preference:v1:'
type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>

/** Personal availability only; never writes publication, approval or permission state. */
export function createBusinessSkillPreferences(storage: () => PreferenceStorage = () => pocLocalStorage) {
  const keyFor = (account: string, packageId: string) => account.trim() && packageId.trim()
    ? `${BUSINESS_SKILL_PREFERENCE_PREFIX}${encodeURIComponent(account.trim())}:${encodeURIComponent(packageId.trim())}` : ''
  return {
    read(account: string, packageId: string): boolean {
      const key = keyFor(account, packageId)
      if (!key) return false
      try {
        const raw = storage().getItem(key)
        if (raw === null) return true
        const parsed = JSON.parse(raw)
        return parsed?.version === 1 && typeof parsed.enabled === 'boolean' ? parsed.enabled : false
      } catch { return false }
    },
    write(account: string, packageId: string, enabled: boolean): boolean {
      const key = keyFor(account, packageId)
      if (!key || typeof enabled !== 'boolean') return false
      try {
        storage().setItem(key, JSON.stringify({ version: 1, enabled }))
        return true
      } catch { return false }
    }
  }
}
