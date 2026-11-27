import assert from 'node:assert/strict'
import test from 'node:test'
import { createOnboardingProgress as progressFor, getPermissionGuideSteps as stepsFor } from '../src/domain/workbenchOnboarding.js'
import * as onboarding from '../src/domain/workbenchOnboarding.js'

function storageWith(entries = []) {
  const values = new Map(entries)
  return {
    values,
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) { values.set(key, value) }
  }
}

test('seen progress survives a new reader and isolates accounts and flows', () => {
  const storage = storageWith()
  const progress = progressFor(storage)
  assert.equal(progress.hasSeen('alice', 'home'), false)
  assert.equal(progress.markSeen('alice', 'home'), true)
  assert.equal(progress.hasSeen('alice', 'home'), true)
  assert.equal(progress.hasSeen('bob', 'home'), false)
  assert.equal(progress.hasSeen('alice', 'permission-0'), false)
  assert.equal(progressFor(storage).hasSeen('alice', 'home'), true)
})

test('each permission stage keeps its own first-visit record', () => {
  const progress = progressFor(storageWith())
  progress.markSeen('alice', 'permission-0')
  progress.markSeen('alice', 'permission-2')
  assert.deepEqual([0, 1, 2, 3].map(stage => progress.hasSeen('alice', `permission-${stage}`)), [true, false, true, false])
})

test('versioned encoded account keys cannot collide with a different account', () => {
  const storage = storageWith()
  const progress = progressFor(storage)
  progress.markSeen('业务:alice/张', 'home')
  assert.deepEqual([...storage.values.keys()], ['leaibot:onboarding:v1:%E4%B8%9A%E5%8A%A1%3Aalice%2F%E5%BC%A0:home'])
  assert.deepEqual(JSON.parse(storage.values.values().next().value), { seen: true })
  assert.equal(progress.hasSeen('业务', 'alice/张:home'), false)
})

test('missing account or flow never records shared anonymous progress', () => {
  const storage = storageWith()
  const progress = progressFor(storage)
  for (const user of [undefined, null, '', '  ', 0, {}]) {
    assert.equal(progress.markSeen(user, 'home'), false)
    assert.equal(progress.hasSeen(user, 'home'), false)
  }
  for (const flow of [undefined, null, '', '  ', 0, {}]) {
    assert.equal(progress.markSeen('alice', flow), false)
    assert.equal(progress.hasSeen('alice', flow), false)
  }
  assert.equal(storage.values.size, 0)
})

test('only a JSON record with boolean seen true suppresses a guide', () => {
  for (const raw of ['{broken', 'null', 'true', 'false', '1', '"seen"', '[]', '{}', '{"seen":false}', '{"seen":"true"}', '{"seen":1}']) {
    const progress = progressFor(storageWith([['leaibot:onboarding:v1:alice:home', raw]]))
    assert.equal(progress.hasSeen('alice', 'home'), false, raw)
  }
  assert.equal(progressFor(storageWith([['leaibot:onboarding:v1:alice:home', '{"seen":true}']])).hasSeen('alice', 'home'), true)
})

test('storage read and write failures preserve seen progress in memory', () => {
  const storage = {
    getItem() { throw new Error('storage disabled') },
    setItem() { throw new Error('storage disabled') }
  }
  const progress = progressFor(storage)
  assert.equal(progress.hasSeen('alice', 'home'), false)
  assert.equal(progress.markSeen('alice', 'home'), true)
  assert.equal(progress.hasSeen('alice', 'home'), true)
  assert.equal(progressFor(storage).hasSeen('alice', 'home'), true)
  assert.equal(progress.hasSeen('bob', 'home'), false)
  assert.equal(progress.hasSeen('alice', 'permission-0'), false)
})

test('unavailable storage and throwing storage properties do not break guides', () => {
  const progress = progressFor(undefined)
  assert.equal(progress.markSeen('without-storage', 'home'), true)
  assert.equal(progressFor(undefined).hasSeen('without-storage', 'home'), true)
  const storage = {
    get getItem() { throw new Error('denied') },
    get setItem() { throw new Error('denied') }
  }
  const guarded = progressFor(storage)
  assert.equal(guarded.hasSeen('alice', 'home'), false)
  assert.equal(guarded.markSeen('alice', 'home'), true)
  assert.equal(guarded.hasSeen('alice', 'home'), true)
})

test('old versions and separate storage contexts do not suppress a new guide', () => {
  const progress = progressFor(storageWith([['leaibot:onboarding:v0:alice:home', '{"seen":true}']]))
  assert.equal(progress.hasSeen('alice', 'home'), false)
  progress.markSeen('alice', 'home')
  assert.equal(progressFor(storageWith()).hasSeen('alice', 'home'), false)
})

test('all five request types begin with type, actual stages, and next-button guidance', () => {
  for (const type of ['change', 'create', 'enable', 'disable', 'reset']) {
    const steps = stepsFor(0, type)
    assert.deepEqual(steps.map(step => step.target), ['.permission-type-grid', '.permission-stage-tabs', '.flow-actions .primary-btn'])
    assert.ok(steps.every(step => step.title && step.body))
    assert.equal(new Set(steps.map(step => step.id)).size, steps.length)
    assert.ok(steps.every(step => step.id && step.note && ['top', 'bottom', 'left', 'right'].includes(step.placement)))
    assert.match(steps.map(step => step.body).join(' '), /POC/)
  }
})

test('permission change and account creation use the four-stage scope and approval flow', () => {
  for (const type of ['change', 'create']) {
    assert.equal(stepsFor(1, type)[0].target, '.permission-step .application-info-form')
    assert.deepEqual(stepsFor(2, type).map(step => step.target), ['.permission-scope-editor .tenant-field', '.permission-scope-editor .scope-action-bar', '.flow-actions .primary-btn'])
    assert.deepEqual(stepsFor(3, type).map(step => step.target), ['.permission-step .approval-route', '.permission-step .execute-summary', '.flow-actions .primary-btn'])
    assert.deepEqual(stepsFor(4, type), [])
  }
})

test('enable guidance targets its dedicated fields, approval route, summary, and footer', () => {
  assert.deepEqual(stepsFor(1, 'enable').map(step => step.target), ['.account-enable-flow .enable-fields', '.enable-fields [data-info-field="reason"]', '.enable-actions .primary-btn'])
  assert.deepEqual(stepsFor(2, 'enable').map(step => step.target), ['.enable-approval-route', '.enable-summary', '.enable-actions .primary-btn'])
  assert.deepEqual(stepsFor(3, 'enable'), [])
})

test('disable guidance moves from information directly to approval without a scope stage', () => {
  assert.equal(stepsFor(1, 'disable')[0].target, '.permission-step .application-info-form')
  assert.deepEqual(stepsFor(2, 'disable').map(step => step.target), ['.permission-step .approval-route', '.permission-step .execute-summary', '.flow-actions .primary-btn'])
  assert.deepEqual(stepsFor(3, 'disable'), [])
})

test('reset guidance follows identity verification and completion instead of approval', () => {
  assert.deepEqual(stepsFor(1, 'reset').map(step => step.target), ['.password-reset-form .person-type-switch', '.password-reset-form', '.flow-actions .primary-btn'])
  assert.deepEqual(stepsFor(2, 'reset').map(step => step.target), ['.reset-complete-summary', '.flow-actions .primary-btn'])
  assert.deepEqual(stepsFor(3, 'reset'), [])
})

test('approval guides explain POC and distinguish submission from taking effect', () => {
  for (const [type, stage] of [['change', 3], ['create', 3], ['enable', 2], ['disable', 2]]) {
    const body = stepsFor(stage, type).map(step => step.body).join(' ')
    assert.match(body, /POC/)
    assert.match(body, /提交不等于.*生效/)
  }
})

test('unsupported stages or types return no misleading guide and results are independent', () => {
  for (const stage of [-1, 0.5, NaN, Infinity, '1', null]) assert.deepEqual(stepsFor(stage, 'change'), [])
  for (const type of ['password', 'unknown', null]) assert.deepEqual(stepsFor(1, type), [])
  const first = stepsFor(0, 'change')
  first[0].title = 'changed by caller'
  first.pop()
  const next = stepsFor(0, 'change')
  assert.equal(next.length, 3)
  assert.notEqual(next[0].title, 'changed by caller')
})

test('different request types can keep independent progress at the same stage number', () => {
  const progress = progressFor(storageWith())
  progress.markSeen('alice', 'permission-change-2')
  assert.equal(progress.hasSeen('alice', 'permission-change-2'), true)
  assert.equal(progress.hasSeen('alice', 'permission-reset-2'), false)
  assert.equal(progress.hasSeen('alice', 'permission-enable-2'), false)
})

test('real accounts take precedence over a demo identity', () => {
  assert.equal(typeof onboarding.permissionGuideAccount, 'function')
  assert.equal(onboarding.permissionGuideAccount('alice', false), 'alice')
  assert.equal(onboarding.permissionGuideAccount('alice', true, 'reviewer'), 'alice')
  assert.equal(onboarding.permissionGuideAccount('  alice  ', true, 'reviewer'), 'alice')
})

test('only an explicit demo entry receives an anonymous fallback identity', () => {
  assert.equal(typeof onboarding.permissionGuideAccount, 'function')
  for (const user of [undefined, null, '', '  ', {}, 0]) {
    assert.equal(onboarding.permissionGuideAccount(user, false), '')
    assert.equal(onboarding.permissionGuideAccount(user, true), 'permission-demo:admin')
  }
  assert.equal(onboarding.permissionGuideAccount('', 'true'), '')
  assert.equal(onboarding.permissionGuideAccount('', 1), '')
  assert.equal(onboarding.permissionGuideAccount('', true, ''), 'permission-demo:admin')
})

test('different anonymous demo identities retain separate first-visit progress', () => {
  assert.equal(typeof onboarding.permissionGuideAccount, 'function')
  const progress = progressFor(storageWith())
  const admin = onboarding.permissionGuideAccount(null, true, 'admin')
  const reviewer = onboarding.permissionGuideAccount(null, true, 'reviewer')
  assert.equal(reviewer, 'permission-demo:reviewer')
  progress.markSeen(admin, 'permission-change-0')
  assert.equal(progress.hasSeen(admin, 'permission-change-0'), true)
  assert.equal(progress.hasSeen(reviewer, 'permission-change-0'), false)
  assert.equal(progress.hasSeen(onboarding.permissionGuideAccount(null, false), 'permission-change-0'), false)
})

function overlayHandoffFor(panel, onResume) {
  assert.equal(typeof onboarding.createGuideOverlayHandoff, 'function', 'overlay guide handoff must be implemented')
  return onboarding.createGuideOverlayHandoff(panel, onResume)
}

function overlayPanel(initiallyOpen = false) {
  let opened = initiallyOpen
  let closeCount = 0
  const attempts = []
  const panel = {
    isOpen() { return opened },
    open(isCurrent) {
      return new Promise((resolve, reject) => {
        attempts.push({
          isCurrent,
          resolve(success) {
            const currentSuccess = success && isCurrent()
            if (currentSuccess) opened = true
            resolve(currentSuccess)
          },
          reject
        })
      })
    },
    close() { closeCount++; opened = false }
  }
  return { panel, attempts, closeCount: () => closeCount, setOpen(value) { opened = value } }
}

test('overlay handoff reuses a user-opened panel without opening, redrawing or closing it', async () => {
  const { panel, attempts, closeCount } = overlayPanel(true)
  const resumes = []
  const handoff = overlayHandoffFor(panel, (...result) => resumes.push(result))
  assert.equal(await handoff.enter(4), true)
  assert.deepEqual(resumes, [[4, true]])
  assert.equal(attempts.length, 0)
  handoff.cancel()
  assert.equal(panel.isOpen(), true)
  assert.equal(closeCount(), 0)
})

test('overlay handoff owns a successfully opened panel and closes it only once on cancel', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const resumes = []
  const handoff = overlayHandoffFor(panel, (...result) => resumes.push(result))
  const pending = handoff.enter(5)
  assert.deepEqual(resumes, [])
  attempts[0].resolve(true)
  assert.equal(await pending, true)
  assert.equal(panel.isOpen(), true)
  assert.deepEqual(resumes, [[5, true]])
  handoff.cancel()
  handoff.cancel()
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 1)
})

test('overlay handoff reports a failed open and never owns the unopened panel', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const resumes = []
  const handoff = overlayHandoffFor(panel, (...result) => resumes.push(result))
  const pending = handoff.enter(5)
  attempts[0].resolve(false)
  assert.equal(await pending, false)
  assert.deepEqual(resumes, [[5, false]])
  handoff.cancel()
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 0)
})

test('overlay handoff turns an opening error into one recoverable guide result', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const resumes = []
  const handoff = overlayHandoffFor(panel, (...result) => resumes.push(result))
  const pending = handoff.enter(5)
  attempts[0].reject(new Error('panel unavailable'))
  assert.equal(await pending, false)
  assert.deepEqual(resumes, [[5, false]])
  handoff.cancel()
  assert.equal(closeCount(), 0)
})

test('cancelled overlay handoff invalidates pending opens without resuming or opening later', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const resumes = []
  const handoff = overlayHandoffFor(panel, (...result) => resumes.push(result))
  const pending = handoff.enter(5)
  assert.equal(attempts[0].isCurrent(), true)
  handoff.cancel()
  assert.equal(attempts[0].isCurrent(), false)
  attempts[0].resolve(true)
  assert.equal(await pending, false)
  assert.deepEqual(resumes, [])
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 0)
})

test('reentered overlay handoff resumes only the latest index when older results arrive late', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const resumes = []
  const handoff = overlayHandoffFor(panel, (...result) => resumes.push(result))
  const first = handoff.enter(4)
  const second = handoff.enter(5)
  assert.equal(attempts[0].isCurrent(), false)
  assert.equal(attempts[1].isCurrent(), true)
  attempts[1].resolve(true)
  assert.equal(await second, true)
  attempts[0].resolve(true)
  assert.equal(await first, false)
  assert.deepEqual(resumes, [[5, true]])
  assert.equal(panel.isOpen(), true)
  handoff.cancel()
  assert.equal(closeCount(), 1)
})

test('reentered overlay handoff retains ownership while reusing its open panel', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const resumes = []
  const handoff = overlayHandoffFor(panel, (...result) => resumes.push(result))
  const pending = handoff.enter(4)
  attempts[0].resolve(true)
  await pending
  assert.equal(await handoff.enter(5), true)
  assert.equal(attempts.length, 1)
  assert.deepEqual(resumes, [[4, true], [5, true]])
  handoff.cancel()
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 1)
})

test('released overlay handoff preserves its open panel and no longer closes it later', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const handoff = overlayHandoffFor(panel, () => {})
  const pending = handoff.enter(4)
  attempts[0].resolve(true)
  await pending
  handoff.release()
  handoff.cancel()
  assert.equal(panel.isOpen(), true)
  assert.equal(closeCount(), 0)
  await handoff.enter(5)
  handoff.cancel()
  assert.equal(attempts.length, 1)
  assert.equal(panel.isOpen(), true)
  assert.equal(closeCount(), 0)
})

test('release also invalidates an unfinished overlay open without a late guide result', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const resumes = []
  const handoff = overlayHandoffFor(panel, (...result) => resumes.push(result))
  const pending = handoff.enter(4)
  handoff.release()
  assert.equal(attempts[0].isCurrent(), false)
  attempts[0].resolve(true)
  assert.equal(await pending, false)
  assert.deepEqual(resumes, [])
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 0)
})

test('overlay cancellation does not close a panel already closed by the user', async () => {
  const state = overlayPanel()
  const handoff = overlayHandoffFor(state.panel, () => {})
  const pending = handoff.enter(4)
  state.attempts[0].resolve(true)
  await pending
  state.setOpen(false)
  handoff.cancel()
  assert.equal(state.panel.isOpen(), false)
  assert.equal(state.closeCount(), 0)
})

test('overlay guidance preserves package configuration and never starts, stops or uses it', async () => {
  const { panel, attempts } = overlayPanel()
  const actions = []
  const packages = [{ id: 'package-1', enabled: false, draft: { name: '已有配置' } }]
  Object.assign(panel, {
    packages,
    start() { actions.push('start') },
    stop() { actions.push('stop') },
    use() { actions.push('use') }
  })
  const before = structuredClone(packages)
  const handoff = overlayHandoffFor(panel, () => {})
  const pending = handoff.enter(4)
  attempts[0].resolve(true)
  await pending
  handoff.cancel()
  assert.equal(panel.packages, packages)
  assert.deepEqual(panel.packages, before)
  assert.deepEqual(actions, [])
})

function completionHandoffFor(panel, onResume = () => {}) {
  const handoff = overlayHandoffFor(panel, onResume)
  assert.equal(typeof handoff.complete, 'function', 'successful guide completion must close the panel')
  return handoff
}

test('overlay completion closes a reused user-opened panel without reopening it', async () => {
  const { panel, attempts, closeCount } = overlayPanel(true)
  const resumes = []
  const handoff = completionHandoffFor(panel, (...result) => resumes.push(result))
  await handoff.enter(5)
  handoff.complete()
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 1)
  assert.equal(attempts.length, 0)
  assert.deepEqual(resumes, [[5, true]])
})

test('overlay completion closes a guide-opened panel and cancel does not close it again', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const handoff = completionHandoffFor(panel)
  const pending = handoff.enter(5)
  attempts[0].resolve(true)
  await pending
  handoff.complete()
  handoff.cancel()
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 1)
})

test('overlay completion does nothing to a panel that was never opened', () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const handoff = completionHandoffFor(panel)
  handoff.complete()
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 0)
  assert.equal(attempts.length, 0)
})

test('repeated overlay completion cannot close a panel opened after the guide ended', async () => {
  const state = overlayPanel(true)
  const handoff = completionHandoffFor(state.panel)
  await handoff.enter(5)
  handoff.complete()
  state.setOpen(true)
  handoff.complete()
  handoff.complete()
  assert.equal(state.closeCount(), 1)
  assert.equal(state.panel.isOpen(), true)
})

test('overlay completion cancels a pending open without opening or resuming afterward', async () => {
  const { panel, attempts, closeCount } = overlayPanel()
  const resumes = []
  const handoff = completionHandoffFor(panel, (...result) => resumes.push(result))
  const pending = handoff.enter(5)
  handoff.complete()
  assert.equal(attempts[0].isCurrent(), false)
  attempts[0].resolve(true)
  assert.equal(await pending, false)
  assert.deepEqual(resumes, [])
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 0)
})

test('overlay completion closes an already visible pending open and ignores its late result', async () => {
  const state = overlayPanel()
  const resumes = []
  const handoff = completionHandoffFor(state.panel, (...result) => resumes.push(result))
  const pending = handoff.enter(5)
  state.setOpen(true)
  handoff.complete()
  state.attempts[0].resolve(true)
  assert.equal(await pending, false)
  assert.deepEqual(resumes, [])
  assert.equal(state.panel.isOpen(), false)
  assert.equal(state.closeCount(), 1)
})

test('a new overlay guide round may complete independently of the previous round', async () => {
  const { panel, attempts, closeCount } = overlayPanel(true)
  const handoff = completionHandoffFor(panel)
  await handoff.enter(5)
  handoff.complete()
  const pending = handoff.enter(5)
  attempts[0].resolve(true)
  await pending
  handoff.complete()
  assert.equal(panel.isOpen(), false)
  assert.equal(closeCount(), 2)
})

test('overlay completion only closes the panel and never starts, stops or sends a task', async () => {
  const { panel, attempts } = overlayPanel()
  const actions = []
  const packages = [{ id: 'package-1', enabled: true, draft: { name: '已有配置' } }]
  const messages = [{ role: 'user', text: '已有任务记录' }]
  Object.assign(panel, {
    packages,
    messages,
    start() { actions.push('start') },
    stop() { actions.push('stop') },
    use() { actions.push('use') },
    send() { actions.push('send') }
  })
  const before = structuredClone({ packages, messages })
  const handoff = completionHandoffFor(panel)
  const pending = handoff.enter(5)
  attempts[0].resolve(true)
  await pending
  handoff.complete()
  assert.equal(panel.isOpen(), false)
  assert.equal(panel.packages, packages)
  assert.equal(panel.messages, messages)
  assert.deepEqual({ packages: panel.packages, messages: panel.messages }, before)
  assert.deepEqual(actions, [])
})
