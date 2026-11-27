import { shallowRef } from 'vue'
import { createOnboardingProgress } from '@/domain/workbenchOnboarding.js'
import { pocLocalStorage } from '@/services/pocStorage'

const request = shallowRef(null)
const progress = createOnboardingProgress(pocLocalStorage)
let sequence = 0

export function requestOnboardingGuide(flow = 'home') {
  request.value = { flow, sequence: ++sequence }
}

export function useWorkbenchOnboarding() {
  return { request, progress }
}
