import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch, type Ref } from 'vue'
import { isPocSandbox } from '@/config/runtimeMode'
import { canDownloadQueries, queryFile } from '@/domain/usageQueryExport.js'

export function useUsageQueryExport(eligible: Ref<boolean>, source: Ref<'daily' | 'sample'>,
  startDate: Ref<string>, endDate: Ref<string>, dateError: Ref<string>) {
  const active = ref(true)
  const enabled = ref(false)
  const busy = ref(false)
  const message = ref('')
  const simulated = computed(() => isPocSandbox || source.value === 'sample')
  const ready = computed(() => active.value && eligible.value)
  let pending: AbortController | undefined

  function cancel() {
    pending?.abort()
    pending = undefined
    busy.value = false
    message.value = ''
  }

  onActivated(() => { active.value = true })
  onDeactivated(() => { active.value = false })
  onScopeDispose(cancel)
  watch([source, startDate, endDate], cancel, { flush: 'sync' })
  watch(ready, async (allowed, _, cleanup) => {
    cancel()
    enabled.value = false
    if (!allowed) return
    const controller = new AbortController()
    cleanup(() => controller.abort())
    try {
      const canExport = await canDownloadQueries(isPocSandbox, controller.signal)
      if (!controller.signal.aborted) enabled.value = canExport
    } catch {
      if (!controller.signal.aborted) message.value = '暂时无法核验下载权限，请刷新后重试。'
    }
  }, { immediate: true, flush: 'sync' })

  async function download() {
    if (!ready.value || !enabled.value || busy.value || dateError.value) return
    message.value = ''
    busy.value = true
    const request = new AbortController()
    pending = request
    try {
      const file = await queryFile({
        sandbox: isPocSandbox, source: source.value, startDate: startDate.value, endDate: endDate.value
      }, request.signal)
      if (request.signal.aborted || !ready.value) return
      if (!file.blob) {
        if (file.denied) enabled.value = false
        message.value = file.message || '明细下载失败，请稍后重试。'
        return
      }
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      document.body.appendChild(link)
      try {
        link.click()
        message.value = simulated.value ? '已开始下载模拟明细。' : '已开始下载工作台提问明细。'
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch {
      if (!request.signal.aborted) message.value = '明细下载失败，请稍后重试。'
    } finally {
      if (pending === request) { pending = undefined; busy.value = false }
    }
  }
  return { enabled, busy, simulated, message, download }
}
