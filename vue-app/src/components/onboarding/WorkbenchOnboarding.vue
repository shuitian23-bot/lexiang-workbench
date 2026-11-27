<template>
  <WorkbenchTour v-if="visible" :key="run" :steps="steps" :before-change="beforeStepChange" @change="onStepChange" @finish="finish" @action="openPermissions" />
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useAIStore } from '@/stores/ai'
import { useWorkbenchOnboarding } from '@/composables/useWorkbenchOnboarding'
import { createGuideOverlayHandoff } from '@/domain/workbenchOnboarding.js'
import { ensureNativeWorkbenchRuntime, isSkillManagerOverlayOpen, openSkillManagerForGuide, closeSkillManagerForGuide } from '@/adapters/legacyWorkbench/nativeWorkbenchRuntime'
import WorkbenchTour from './WorkbenchTour.vue'

const app = useAppStore()
const ai = useAIStore()
const route = useRoute()
const router = useRouter()
const { request, progress } = useWorkbenchOnboarding()
const visible = ref(false)
const run = ref(0)
let owner = ''
let generation = 0
let waitingRoute = ''

const packageHandoff = createGuideOverlayHandoff({
  isOpen: isSkillManagerOverlayOpen,
  open: isCurrent => openSkillManagerForGuide(router, isCurrent),
  close: closeSkillManagerForGuide
}, (_index, opened) => {
  if (!owner || owner !== app.user || waitingRoute !== route.path) return
  if (!opened) app.notify('技能包暂未打开，请稍后点击“下一步”重试。')
})

const steps = computed(() => [
  {
    id: 'permissions', target: '[data-onboarding="account"]', placement: 'right',
    title: '先从这里申请权限',
    body: '点击左下角账号，进入「权限管理 → 权限申请」，选择所需事项并提交申请。也可以在这里查看审批进度。',
    note: '提交申请后需等待审批，并确认权限实际生效。已有权限可直接使用工作台。',
    actionLabel: '去申请权限'
  },
  {
    id: 'menus', target: '#sidebar-nav', placement: 'right',
    title: '从左侧菜单进入业务页面',
    body: '左侧菜单按业务类型组织，例如会员、订单、商务、商品等。进入相应菜单，可以进行查询、配置和审核等操作。菜单收起时，点击左上角展开。',
    note: '可用菜单、操作和数据范围以当前账号权限为准。'
  },
  {
    id: 'ai', target: '#ai-panel.open .ai-panel-header, #ai-toggle-btn', placement: 'left',
    title: '用 AI 助手处理业务任务',
    body: 'AI 助手支持通过对话查询、分析和处理任务，也可以管理技能包、新建会话和查看历史会话。点击“下一步”，认识输入框。',
    note: 'AI 也遵循当前账号权限；涉及修改、发布或导出时，请核对影响范围并按提示确认。'
  },
  {
    id: 'ai-input', target: '#ai-panel.open .ai-composer-box', placement: 'left',
    title: '在这里输入你的任务',
    body: '写清楚要做什么、时间和业务范围。例如：“分析本周认证审核的失败原因，生成一份报告”。输入后按 Enter 或点击右侧发送，Shift + Enter 可换行。',
    note: '左侧回形针可补充文件；发送前请检查内容与所需范围。'
  },
  {
    id: 'packages', target: '#ai-panel.open .ai-action-settings, #ai-toggle-btn', placement: 'left',
    title: '技能包，让 AI 具备业务能力',
    body: '技能包把常用业务能力整理在一起。点击“下一步”打开技能包，了解如何查找、查看和启停。业务使用无需创建 Skill。',
    note: '开启技能包不会增加账号权限。创建与维护 Skill 由 PM 或管理员通过原有入口完成。'
  },
  {
    id: 'package-search', target: '#agent-skill-modal.open .skill-page-toolbar', placement: 'bottom',
    title: '先找到需要的技能包',
    body: '在右侧搜索框按名称、分类或用途查找。左侧可切换“全部”“已开启”“已关闭”，快速查看当前状态。',
    note: '需要时可再次打开技能包，自行搜索和筛选。'
  },
  {
    id: 'package-content', target: '#agent-skill-modal.open .agent-skill-card, #agent-skill-modal.open .skill-page-empty', placement: 'right',
    title: '先了解技能包能做什么',
    body: '每张卡片展示技能包名称、用途、分类标签和开启状态，下方可查看创建人及使用信息。先阅读说明，确认能力适合本次业务任务。',
    note: '卡片上的赞、踩可反馈使用体验。若没有搜索结果，可清空关键词或切换筛选。'
  },
  {
    id: 'package-switch', target: '#agent-skill-modal.open .skill-package-switch, #agent-skill-modal.open .skill-page-empty', placement: 'top',
    title: '按需开启或关闭技能包',
    body: '“开”表示参与 AI 任务匹配，“关”表示不参与。需要时可再次打开技能包，按需操作卡片上的开关。',
    note: '开启不代表增加账号权限，也不会立即执行任务。实际操作仍遵循当前账号权限与确认流程。'
  },
  {
    id: 'package-use', target: '#agent-skill-modal.open .agent-skill-modal-head .agent-skill-modal-close', placement: 'left',
    title: '回到 AI 助手使用技能包',
    body: '点击“完成指引”后会自动关闭技能包。回到 AI 助手输入任务、时间和业务范围，让 AI 调用已开启的能力。',
    note: '例如：“用经营指标解读分析本周运营情况”。涉及修改、发布或导出时，先核对影响范围并按提示确认。'
  }
])

async function start(force = false) {
  const current = ++generation
  packageHandoff.cancel()
  visible.value = false
  await nextTick()
  if (current !== generation || !app.user || ai.usageNoticeOpen) return
  if (!force && (route.meta.pageId === 'agent.permissions' || progress.hasSeen(app.user, 'home'))) return
  owner = app.user
  run.value++
  visible.value = true
}

function finish(reason) {
  generation++
  if (reason === 'complete') {
    packageHandoff.complete()
    const focusTarget = document.querySelector('#ai-panel.open #ai-input') || document.querySelector('#ai-toggle-btn')
    focusTarget?.focus({ preventScroll: true })
  } else packageHandoff.release()
  if (reason !== 'unavailable' && owner === app.user) progress.markSeen(owner, 'home')
  visible.value = false
}

function openPermissions() {
  generation++
  packageHandoff.cancel()
  visible.value = false
  app.setActiveTempTab(null)
  app.ensureStaticTab('agent.permissions')
  app.setActiveStaticTab('agent.permissions')
  router.push('/agent/permissions')
}

async function beforeStepChange(nextIndex, currentIndex) {
  if (steps.value[nextIndex]?.id === 'ai-input' && !ai.open) {
    return owner === app.user && ai.openPanelForOnboarding()
  }
  if (currentIndex !== 4 || nextIndex !== 5) return true
  const current = generation
  waitingRoute = route.path
  const opened = await packageHandoff.enter(nextIndex)
  return opened && current === generation && owner === app.user && waitingRoute === route.path
}

function onStepChange(index) {
  if (index === 4 && isSkillManagerOverlayOpen()) {
    packageHandoff.cancel()
    closeSkillManagerForGuide()
  }
  if (index === 3 && ai.open && !isSkillManagerOverlayOpen()) {
    // Prepare the existing runtime while the user reads the input introduction.
    void ensureNativeWorkbenchRuntime(router).catch(() => {})
  }
}

watch(() => [app.user, route.path], () => start(), { immediate: true })
watch(() => ai.usageNoticeOpen, shown => {
  if (shown) visible.value = false
  else start()
})
watch(request, value => {
  if (value?.flow === 'home') start(true)
})
onBeforeUnmount(() => {
  generation++
  packageHandoff.cancel()
})
</script>
