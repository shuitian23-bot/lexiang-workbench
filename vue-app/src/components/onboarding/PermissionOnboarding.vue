<template>
  <WorkbenchTour v-if="visible" :key="run" :steps="steps" @finish="finish" />
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useWorkbenchOnboarding } from '@/composables/useWorkbenchOnboarding'
import { getPermissionGuideSteps, permissionGuideAccount } from '@/domain/workbenchOnboarding.js'
import { isPocSandbox } from '@/config/runtimeMode'
import WorkbenchTour from './WorkbenchTour.vue'

const props = defineProps({
  stage: { type: Number, default: 0 },
  requestType: { type: String, default: 'change' },
  enabled: { type: Boolean, default: false },
  demoIdentity: { type: String, default: 'admin' }
})
const app = useAppStore()
const route = useRoute()
const { request, progress } = useWorkbenchOnboarding()
const account = computed(() => permissionGuideAccount(app.user, isPocSandbox, props.demoIdentity))
const steps = computed(() => getPermissionGuideSteps(props.stage, props.requestType))
const flow = computed(() => props.stage === 0 ? 'permission-start' : `permission-${props.requestType}-${props.stage}`)
const visible = ref(false)
const run = ref(0)
let owner = ''
let activeFlow = ''
let generation = 0

async function start(force = false) {
  const current = ++generation
  visible.value = false
  await nextTick()
  if (current !== generation || !props.enabled || route.path !== '/agent/permissions'
    || !account.value || !steps.value.length || (!force && (progress.hasSeen(account.value, flow.value)
      || progress.hasSeen(account.value, 'permission-dismissed')))) return
  owner = account.value
  activeFlow = flow.value
  run.value++
  visible.value = true
}

function finish(reason) {
  if (reason !== 'unavailable' && owner === account.value) progress.markSeen(owner, activeFlow)
  if (['skip', 'close'].includes(reason) && owner === account.value) progress.markSeen(owner, 'permission-dismissed')
  visible.value = false
}

watch(() => [props.enabled, flow.value, account.value, route.path], () => start(), { immediate: true })
watch(request, value => {
  if (value?.flow === 'permission') start(true)
  if (value?.flow === 'home') visible.value = false
})
</script>
