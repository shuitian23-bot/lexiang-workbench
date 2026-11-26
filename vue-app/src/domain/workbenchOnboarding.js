const STORAGE_PREFIX = 'leaibot:onboarding:v1:'
const storageMemories = new WeakMap()
const unavailableStorageMemory = new Set()

function memoryFor(storage) {
  if (storage === null || !['object', 'function'].includes(typeof storage)) return unavailableStorageMemory
  if (!storageMemories.has(storage)) storageMemories.set(storage, new Set())
  return storageMemories.get(storage)
}

function progressKey(user, flow) {
  if (typeof user !== 'string' || !user.trim() || typeof flow !== 'string' || !flow.trim()) return null
  try {
    return `${STORAGE_PREFIX}${encodeURIComponent(user.trim())}:${flow.trim()}`
  } catch {
    return null
  }
}

/** Anonymous identities are scoped to the explicitly selected POC demo entry. */
export function permissionGuideAccount(user, isDemo, demoIdentity = 'admin') {
  if (typeof user === 'string' && user.trim()) return user.trim()
  return isDemo === true ? `permission-demo:${demoIdentity || 'admin'}` : ''
}

/** Own only panels opened by this guide, and ignore obsolete async opens. */
export function createGuideOverlayHandoff(panel, onResume) {
  let generation = 0
  let owned = false
  let completed = false

  return {
    async enter(index) {
      const current = ++generation
      completed = false
      const isCurrent = () => current === generation
      if (panel.isOpen()) {
        onResume(index, true)
        return true
      }
      owned = false
      let result = false
      try {
        result = await panel.open(isCurrent)
      } catch {
        // An unavailable panel must let the guide resume with its fallback.
      }
      if (!isCurrent()) return false
      const opened = result === true
      owned = opened
      onResume(index, opened)
      return opened
    },
    cancel() {
      generation++
      const closeOwned = owned
      owned = false
      if (closeOwned && panel.isOpen()) panel.close()
    },
    release() {
      generation++
      owned = false
    },
    complete() {
      generation++
      owned = false
      if (completed) return
      completed = true
      if (panel.isOpen()) panel.close()
    }
  }
}

/** Storage is supplied by the caller so this module also works without a window. */
export function createOnboardingProgress(storage) {
  const memory = memoryFor(storage)
  return {
    hasSeen(user, flow) {
      const key = progressKey(user, flow)
      if (!key) return false
      if (memory.has(key)) return true
      try {
        const record = JSON.parse(storage?.getItem(key) ?? 'null')
        if (record && !Array.isArray(record) && typeof record === 'object' && record.seen === true) {
          memory.add(key)
          return true
        }
      } catch {
        // A blocked store or malformed record must not block the workbench.
      }
      return false
    },
    markSeen(user, flow) {
      const key = progressKey(user, flow)
      if (!key) return false
      memory.add(key)
      try {
        storage?.setItem(key, JSON.stringify({ seen: true }))
      } catch {
        // Keep the explicit completion/skip in this session when persistence fails.
      }
      return true
    }
  }
}

const requestTypes = new Set(['change', 'create', 'enable', 'disable', 'reset'])

function slide(id, target, title, body, placement = 'bottom') {
  return {
    id,
    target,
    title,
    body,
    placement,
    note: '当前为 POC 演示。引导只作说明，不会代填、提交或执行操作。'
  }
}

function typeSteps() {
  return [
    slide('permission-type', '.permission-type-grid', '先选本次申请类型', '按实际需求选择权限变更、创建账号、启用账号、禁用账号或重置密码；页面会展示当前账号可用的类型。当前为 POC 链路。'),
    slide('permission-stages', '.permission-stage-tabs', '按步骤完成申请', '所选类型会决定后续步骤。已到达的步骤可返回检查，未到达的步骤会保持锁定。'),
    slide('permission-type-next', '.flow-actions .primary-btn', '准备好后进入下一步', '关闭指引后，由你点击「下一步」继续填写。切换申请类型前，请先确认要办理的事项。', 'top')
  ]
}

function informationSteps(type) {
  const descriptions = {
    change: '确认申请人和被申请人信息，按页面要求补充人员类型、关联人或审批人。自动带出的信息以当前页面为准。',
    create: '此处为外部协作人员创建账号。填写被申请人用户名、初始密码和关联人 ITCode，并核对页面要求的其他信息。',
    disable: '先确认要禁用的账号及人员类型；外部人员按页面要求填写关联人。核对账号，避免影响其他人员。'
  }
  return [
    slide(`permission-${type}-info`, '.permission-step .application-info-form', '核对本次申请信息', descriptions[type]),
    slide(`permission-${type}-reason`, '.permission-step .application-info-form [data-info-field="reason"]', '写清楚申请原因', type === 'disable' ? '说明禁用账号的业务原因、影响范围，以及是否需要保留已有权限，便于审批人判断。' : '说明业务场景、使用周期和所需范围；填写时留意必填项及字段旁的提示。'),
    slide(`permission-${type}-info-next`, '.flow-actions .primary-btn', '检查填写结果再继续', '关闭指引后，由你点击「下一步」。如有遗漏，页面会在对应字段提示需要补充的内容。', 'top')
  ]
}

function enableInformationSteps() {
  return [
    slide('permission-enable-info', '.account-enable-flow .enable-fields', '填写要恢复使用的账号', '按人员类型填写被申请人账号或用户名；外部协作人员还需填写关联人 ITCode。启用账号会保留原有权限。'),
    slide('permission-enable-reason', '.enable-fields [data-info-field="reason"]', '说明恢复使用的原因', '填写恢复账号的业务原因、使用范围和期望时间，供系统管理员审批时参考。'),
    slide('permission-enable-info-next', '.enable-actions .primary-btn', '核对信息后查看审批路径', '关闭指引后，由你点击「下一步」检查申请摘要和审批路径。若页面提示已有申请，请查看已有申请进度。', 'top')
  ]
}

function scopeSteps(type) {
  return [
    slide(`permission-${type}-tenant`, '.permission-scope-editor .tenant-field', '先确认所属租户', '选择本次需要使用的租户，可多选。核对业务归属后，再配置对应的角色和数据范围。'),
    slide(`permission-${type}-scope`, '.permission-scope-editor .scope-action-bar', '按业务需要选择权限范围', '可添加角色、复制他人角色或选择数据权限，并在下方检查已选内容。仅申请本次业务所需范围。'),
    slide(`permission-${type}-scope-next`, '.flow-actions .primary-btn', '确认范围后进入审批执行', '关闭指引后，由你点击「下一步」核对审批路径。此处仍是 POC 申请配置，选择权限不代表权限已生效。', 'top')
  ]
}

function approvalSteps(type) {
  const isEnable = type === 'enable'
  const routeTarget = isEnable ? '.enable-approval-route' : '.permission-step .approval-route'
  const summaryTarget = isEnable ? '.enable-summary' : '.permission-step .execute-summary'
  const buttonTarget = isEnable ? '.enable-actions .primary-btn' : '.flow-actions .primary-btn'
  const routeDescription = isEnable
    ? '启用账号由系统管理员审批。审批通过并完成启用后，需重新登录；登录时还会检查工作台权限。'
    : type === 'disable'
      ? '禁用账号由系统管理员审批。禁用会影响账号登录及业务操作，提交前请再次核对被申请人。'
      : '核对页面列出的关系确认、直线经理和业务负责人等必要节点，实际审批路径以本次申请展示为准。'
  return [
    slide(`permission-${type}-approval`, routeTarget, '核对本次审批路径', routeDescription),
    slide(`permission-${type}-summary`, summaryTarget, '再检查一次申请摘要', '确认申请类型、被申请人和本次范围。需要修改时，可关闭指引后使用「上一步」返回检查。'),
    slide(`permission-${type}-submit`, buttonTarget, '确认后由你提交申请', '当前为 POC 链路，提交不等于账号或权限已经生效。关闭指引后，由你决定是否点击「提交申请」，并在申请进度中查看后续结果。', 'top')
  ]
}

function resetSteps(stage) {
  if (stage === 1) {
    return [
      slide('permission-reset-method', '.password-reset-form .person-type-switch', '选择本人的验证方式', '重置密码仅限当前用户本人。记得旧密码时选择旧密码验证；忘记旧密码时，可选择绑定手机号或邮箱验证。'),
      slide('permission-reset-fields', '.password-reset-form', '完成身份验证并填写新密码', '按所选方式填写旧密码或绑定信息与验证码，再输入新密码和确认密码。请留意字段旁的验证提示。'),
      slide('permission-reset-confirm', '.flow-actions .primary-btn', '核对后确认重置', '当前为 POC 演示。关闭指引后，由你点击「确认重置」执行页面提供的验证与修改流程；此项操作无需审批。', 'top')
    ]
  }
  return [
    slide('permission-reset-result', '.reset-complete-summary', '查看本次重置结果', '这里展示当前 POC 密码重置的结果、账号和验证方式。本次自助重置不会进入权限审批列表。'),
    slide('permission-reset-finish', '.flow-actions .primary-btn', '确认结果后完成流程', '关闭指引后，由你点击「完成」结束本次流程。如需再次操作，请重新选择申请类型。', 'top')
  ]
}

/** Follow the actual AgentPermissionsView and AccountEnableRequestFlow stages. */
export function getPermissionGuideSteps(stage, type = 'change') {
  if (!Number.isInteger(stage) || stage < 0 || !requestTypes.has(type)) return []
  if (stage === 0) return typeSteps()
  if (type === 'reset') return stage <= 2 ? resetSteps(stage) : []
  if (type === 'enable') {
    if (stage === 1) return enableInformationSteps()
    return stage === 2 ? approvalSteps(type) : []
  }
  if (stage === 1) return informationSteps(type)
  if (type === 'disable') return stage === 2 ? approvalSteps(type) : []
  if (stage === 2) return scopeSteps(type)
  return stage === 3 ? approvalSteps(type) : []
}
