<template>
  <div class="sidebar-footer">
    <div class="user-info" data-onboarding="account" @click="$emit('toggle-user-menu', $event)">
      <div class="user-avatar">{{ userInitial }}</div>
      <div class="user-meta">
        <div class="user-name">{{ user }}</div>
        <div class="user-role">{{ role }}</div>
      </div>
      <span
        class="user-logout"
        title="退出登录"
        @click.stop="$emit('logout')"
      >退出</span>
    </div>

    <Teleport to="body">
      <div
        v-if="userMenuVisible"
        class="user-menu-popover account-hub-popover open"
        aria-label="账号工作区入口"
        @click.self="$emit('close-user-menu')"
      >
        <div class="account-hub-panel" @click.stop>
          <button type="button" class="account-hub-close" @click="$emit('close-user-menu')" aria-label="关闭">×</button>
          <div class="account-hub-row account-hub-row-primary">
            <button type="button" class="account-hub-card account-hub-card-create primary" @click="$emit('open-skill-create')">
              <span class="account-hub-icon account-hub-create-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14" /></svg></span>
              <b>创建 Skill</b>
              <small>从业务场景定义新能力、参数、输入输出和审批规则。</small>
            </button>
            <button
              v-if="canCreateScenarioPackage"
              type="button"
              class="account-hub-card account-hub-card-create primary"
              @click="$emit('open-scenario-package-create')"
            >
              <span class="account-hub-icon account-hub-create-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="15" width="6" height="6" rx="1.5"/><path d="M6 9v6M9 6h6v6M12 16h8M16 12v8"/></svg></span>
              <b>创建场景技能包</b>
              <small>按业务场景组合、串联已发布 Skill，并完成权限与版本评估。</small>
            </button>
            <button type="button" class="account-hub-card account-hub-card-manage" @click="$emit('open-skill-manager')">
              <span class="account-hub-icon">◎</span>
              <b>Skill Hub</b>
              <small>查看已提交 Skill 状态，处理审批、发布、启用或禁用。</small>
            </button>
          </div>
          <div class="account-hub-row">
            <button type="button" class="account-hub-card account-hub-card-manage" @click="$emit('open-scheduled-tasks')">
              <span class="account-hub-icon account-hub-create-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>
                </svg>
              </span>
              <b>我的定时任务</b>
              <small>查看执行计划、历史记录和结果。通过 AI 助手创建或取消。</small>
            </button>
            <button v-if="canViewUsageDashboard || canViewUsageContacts" type="button" class="account-hub-card account-hub-card-manage" @click="$emit('open-usage-dashboard')">
              <span class="account-hub-icon account-hub-create-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path v-if="canViewUsageDashboard" d="M4 4v16h16M8 15v-4M13 15V7M18 15V4"/>
                  <path v-else d="M21 11.5a2 2 0 0 1-2 2H9l-5 4v-4.5a2 2 0 0 1-1-1.7V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2ZM8 9h8"/>
                </svg>
              </span>
              <template v-if="canViewUsageDashboard">
                <b>Skill使用数据看板</b>
                <small>查看平台访问、AI 互动、Skill 及创建人统计。</small>
              </template>
              <template v-else>
                <b>Badcase 记录</b>
                <small>查看你发起或收到的 AI 助手反馈。</small>
              </template>
            </button>
            <button type="button" class="account-hub-card account-hub-card-manage" @click="$emit('open-permission-manager')">
              <span class="account-hub-icon">◇</span>
              <b>权限管理</b>
              <small>管理菜单权限、Skill 权限、数据范围和审批边界。</small>
            </button>
          </div>
          <div class="account-hub-row">
            <button type="button" class="account-hub-card account-hub-card-manage" @click="$emit('open-onboarding')">
              <span class="account-hub-icon" aria-hidden="true">?</span>
              <b>新手指引</b>
              <small>重新认识权限申请、业务菜单、AI 助手与技能包。</small>
            </button>
            <button type="button" class="account-hub-card account-hub-card-manage account-hub-card-log" @click="$emit('open-poc-log')">
              <span class="account-hub-icon">LOG</span>
              <b>调整日志</b>
              <small>查看功能调整记录。仅用于 POC 记录。</small>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
defineProps({
  canViewUsageDashboard: {
    type: Boolean,
    default: false
  },
  canViewUsageContacts: {
    type: Boolean,
    default: false
  },
  canCreateScenarioPackage: {
    type: Boolean,
    default: false
  },
  user: {
    type: String,
    default: ''
  },
  role: {
    type: String,
    default: ''
  },
  userInitial: {
    type: String,
    default: 'A'
  },
  userMenuVisible: {
    type: Boolean,
    default: false
  }
})

defineEmits([
  'toggle-user-menu',
  'close-user-menu',
  'logout',
  'open-skill-create',
  'open-scenario-package-create',
  'open-skill-manager',
  'open-permission-manager',
  'open-usage-dashboard',
  'open-scheduled-tasks',
  'open-onboarding',
  'open-poc-log'
])
</script>

<style scoped>
.account-hub-popover { align-items: safe center; }
.account-hub-panel { container-type: inline-size; }
.account-hub-row { display: flex; grid-column: 1 / -1; gap: var(--space-4, 16px); min-width: 0; }
.account-hub-row:not(:has(> .account-hub-card)) { display: none; }
.account-hub-row > button { flex: 1 1 0; min-width: 0; }
.account-hub-create-icon { width: 28px; height: 28px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
.account-hub-create-icon svg { width: 18px; height: 18px; }
.account-hub-card-log { grid-column: 1 / -1; min-height: 0; padding: var(--space-4, 16px); }
@container (max-width: 720px) {
  .account-hub-row-primary { flex-wrap: wrap; }
  .account-hub-row-primary > button { flex-basis: calc(50% - var(--space-2, 8px)); }
}
@container (max-width: 480px) {
  .account-hub-row { flex-direction: column; }
  .account-hub-row > button { flex-basis: auto; }
}
</style>
