<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, reactive, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import FormControl from '@/views/ai-product/primitives/FormControl.vue'
import SectionCard from '@/views/ai-product/primitives/SectionCard.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import { readCatalog } from './private-customization/catalogStorage'
import type { CustomProduct } from './private-customization/catalogData'
import CustomizationPreview from './government-custom-order/CustomizationPreview.vue'
import {
  findCustomer, fonts, localDateTime, maintainedOptions, money, options, orderProducts, requiredProductFa, validateEngraving, validityError,
  type Art, type ImageOption, type OptionId, type OrderProduct, type Position
} from './government-custom-order/configuration'
import { editOrder, loadOrderDraft, loadOrderRecord, saveProductDetailPreview, submitOrder, type ProductDetailSnapshot } from './government-custom-order/previewStorage'

type UploadedArtwork = Art & { file: Blob }

const props = defineProps<{ fresh?: boolean; resumeDraft?: boolean; recordId?: string }>()
const router = useRouter()
const catalog = shallowRef<CustomProduct[]>([])
const catalogError = ref(false)
const editLoadError = ref('')
const editDirty = ref(false)
const title = computed(() => props.recordId ? '修改政企私定商品配置' : '政企私定商品配置')
const maintenanceMessage = '请先在「私人定制」中维护该商品的定制功能。'
const query = ref('')
const searched = ref(false)
const product = ref<OrderProduct | null>(null)
const productChecked = ref(false)
const lenovoId = ref('')
const now = Date.now()
const startsAt = ref(localDateTime(now))
const expiresAt = ref(localDateTime(now + 7 * 86400000))
const customer = computed(() => findCustomer(lenovoId.value))
const validityAttempted = ref(false)
const validationTime = ref(Date.now())
const validityIssue = computed(() => validityAttempted.value ? validityError(startsAt.value, expiresAt.value, validationTime.value) : '')
const rangeInvalidField = computed(() => validityIssue.value ? startsAt.value ? 'end' : 'start' : '')
const missingCustomerId = ref(false)
const submitError = ref('')
const submitting = ref(false)
const loadingDraft = ref(true)
let activeDraftVersion: string | null | undefined
const selected = ref<OptionId[]>([])
const confirmed = ref(false)
const engraving = ref('')
const font = ref(fonts[0].value)
const artwork = reactive<Record<ImageOption, UploadedArtwork | null>>({ cover: null, boot: null })
const fileError = reactive<Record<ImageOption, string>>({ cover: '', boot: '' })
const checking = reactive<Record<ImageOption, boolean>>({ cover: false, boot: false })
const fileRequest = { cover: 0, boot: 0 }
const fields = ref<HTMLElement | null>(null)
const attempted = ref(false)
const previewLoading = ref(false)
const previewError = ref('')
const previewLink = ref('')

const maintainedFor = (code: string) => maintainedOptions(code, catalog.value)
const available = computed(() => product.value ? maintainedFor(product.value.code) : new Set<OptionId>())
const availableLabels = computed(() => options.filter(option => available.value.has(option.id)).map(option => option.label).join('、'))
const eligibleProduct = computed(() => product.value?.fa === requiredProductFa)
const canConfigure = computed(() => eligibleProduct.value && !!available.value.size && !!lenovoId.value.trim() && !editLoadError.value)
const chosenOptions = computed(() => options.filter(option => selected.value.includes(option.id) && available.value.has(option.id)))
const imageOptions = computed(() => chosenOptions.value.filter(option => option.id !== 'engrave'))
const matches = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return keyword ? orderProducts.filter(item => item.fa === requiredProductFa &&
    [item.code, item.name].some(value => value.toLowerCase().includes(keyword))) : []
})
watch(available, supported => {
  if (!product.value) return
  selected.value = selected.value.filter(id => supported.has(id))
})
const engravingError = computed(() =>
  attempted.value || engraving.value ? validateEngraving(engraving.value) : ''
)
const selectedImageLoading = computed(() => imageOptions.value.some(option => checking[option.id as ImageOption]))

function invalidateConfirmation() {
  confirmed.value = false
  if (props.recordId && !loadingDraft.value) editDirty.value = true
}

onBeforeRouteLeave(() => !editDirty.value || window.confirm('当前修改尚未提交，确定返回吗？'))

function updateQuery(value: string) {
  if (product.value) invalidateConfirmation()
  product.value = null
  query.value = value
  searched.value = !!value.trim()
}

function search() {
  searched.value = true
}

function chooseProduct(item: OrderProduct) {
  product.value = item
  query.value = item.code
  searched.value = false
  invalidateConfirmation()
}

function toggleOption(id: OptionId) {
  if (!canConfigure.value || !available.value.has(id)) return
  selected.value = selected.value.includes(id)
    ? selected.value.filter(option => option !== id)
    : [...selected.value, id]
  invalidateConfirmation()
}

function updateConfirmation(event: Event) {
  confirmed.value = (event.target as HTMLInputElement).checked
}

function replaceArt(kind: ImageOption, art: UploadedArtwork | null) {
  const previous = artwork[kind]
  if (previous) URL.revokeObjectURL(previous.url)
  artwork[kind] = art
  fileError[kind] = ''
  invalidateConfirmation()
}

async function upload(kind: ImageOption, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const request = ++fileRequest[kind]
  fileError[kind] = ''
  checking[kind] = true
  try {
    if (!['image/jpeg', 'image/png'].includes(file.type) ||
        file.size < 200 * 1024 || file.size > 5 * 1024 * 1024) {
      throw new Error('请上传 200 KB 至 5 MB 的 JPG 或 PNG 图片。')
    }
    const bitmap = await createImageBitmap(file).catch(() => null)
    if (!bitmap) throw new Error('无法读取图片，请更换文件后重试。')
    const largeEnough = bitmap.width >= 1280 && bitmap.height >= 720
    bitmap.close()
    if (!largeEnough) throw new Error('图片尺寸不能低于 1280 × 720 像素。')
    if (request === fileRequest[kind]) {
      replaceArt(kind, { name: file.name, file, url: URL.createObjectURL(file), position: { x: 0, y: 0 } })
    }
  } catch (error) {
    if (request === fileRequest[kind] && error instanceof Error) fileError[kind] = error.message
  } finally {
    if (request === fileRequest[kind]) checking[kind] = false
  }
}

function removeArt(kind: ImageOption) {
  fileRequest[kind] += 1
  checking[kind] = false
  replaceArt(kind, null)
}

function moveArt(kind: ImageOption, position: Position) {
  const art = artwork[kind]
  if (!art) return
  art.position = position
  invalidateConfirmation()
}

function snapshotArtwork(kind: ImageOption) {
  const image = artwork[kind]
  if (!image || !selected.value.includes(kind)) return null
  return { name: image.name, file: image.file, position: { ...image.position } }
}

function currentSnapshot(): ProductDetailSnapshot {
  return {
    product: product.value ? { ...product.value } : null,
    lenovoId: lenovoId.value.trim(),
    customer: customer.value?.name || '',
    startsAt: new Date(startsAt.value).toISOString(),
    expiresAt: new Date(expiresAt.value).toISOString(),
    selected: [...selected.value],
    engraving: engraving.value.trim(),
    font: font.value,
    artwork: { cover: snapshotArtwork('cover'), boot: snapshotArtwork('boot') }
  }
}

function customerOrValidityIssue() {
  validationTime.value = Date.now()
  missingCustomerId.value = !lenovoId.value.trim()
  validityAttempted.value = true
  if (missingCustomerId.value) return 'government-lenovo-id'
  if (validityIssue.value) return startsAt.value ? 'government-valid-until' : 'government-valid-from'
  return ''
}

function leftFieldGroup(event: FocusEvent) {
  const group = event.currentTarget as HTMLElement
  return !(event.relatedTarget instanceof Node) || !group.contains(event.relatedTarget)
}

function leaveValidityRange(event: FocusEvent) {
  if (leftFieldGroup(event)) {
    validationTime.value = Date.now()
    validityAttempted.value = true
  }
}

function leaveProductLookup(event: FocusEvent) {
  if (leftFieldGroup(event)) productChecked.value = true
}

async function focusField(id: string) {
  await nextTick()
  fields.value?.querySelector<HTMLElement>(`#${id}`)?.focus()
}

async function openProductPreview() {
  if (!canConfigure.value || previewLoading.value || submitting.value) return
  previewError.value = ''
  previewLink.value = ''
  const invalidId = customerOrValidityIssue()
  if (invalidId) {
    await focusField(invalidId)
    return
  }
  const tab = window.open('about:blank', '_blank')
  if (tab) tab.opener = null
  previewLoading.value = true
  try {
    const previewId = crypto.randomUUID()
    const href = router.resolve({ name: 'government-product-detail-preview', params: { previewId } }).href
    await saveProductDetailPreview(previewId, currentSnapshot(), !props.recordId)
    if (!props.recordId) activeDraftVersion = previewId
    if (tab && !tab.closed) tab.location.replace(href)
    else previewLink.value = href
  } catch {
    tab?.close()
    previewError.value = '无法保存方案和生成预览，请检查浏览器存储后重试。'
  } finally {
    previewLoading.value = false
  }
}

async function submit() {
  if (!canConfigure.value || submitting.value || previewLoading.value) return
  submitError.value = ''
  attempted.value = true
  const customerIssue = customerOrValidityIssue()
  const missingImage = imageOptions.value.find(option => !artwork[option.id as ImageOption])
  const invalidId = !product.value ? 'government-product-search'
    : customerIssue || (!chosenOptions.value.length ? `government-option-${[...available.value][0]}`
    : missingImage ? `government-upload-${missingImage.id}`
    : selected.value.includes('engrave') && engravingError.value ? 'government-engraving'
    : !confirmed.value ? 'government-confirmed'
    : '')
  if (invalidId) {
    await focusField(invalidId)
    return
  }
  submitting.value = true
  try {
    const snapshot = currentSnapshot()
    const id = props.recordId ? await editOrder(props.recordId, snapshot) : await submitOrder(snapshot, activeDraftVersion)
    resetForm()
    await router.push({ name: 'government-order-list', query: props.recordId ? { edited: id } : { submitted: id } })
  } catch {
    submitError.value = '提交失败，配置已保留，请重试。'
  } finally {
    submitting.value = false
  }
}

function resetForm() {
  activeDraftVersion = undefined
  const time = Date.now()
  query.value = ''
  searched.value = false
  product.value = null
  productChecked.value = false
  lenovoId.value = ''
  startsAt.value = localDateTime(time)
  expiresAt.value = localDateTime(time + 7 * 86400000)
  selected.value = []
  engraving.value = ''
  font.value = fonts[0].value
  removeArt('cover')
  removeArt('boot')
  attempted.value = false
  missingCustomerId.value = false
  validityAttempted.value = false
  previewLink.value = ''
  previewError.value = ''
  editDirty.value = false
}

function restoreSnapshot(draft: ProductDetailSnapshot) {
  const saved = draft.product
  product.value = saved ? { ...orderProducts.find(item => item.code === saved.code), ...saved } : null
  query.value = saved?.code || ''
  lenovoId.value = draft.lenovoId || ''
  if (draft.startsAt) startsAt.value = localDateTime(Date.parse(draft.startsAt))
  if (draft.expiresAt) expiresAt.value = localDateTime(Date.parse(draft.expiresAt))
  selected.value = draft.selected.filter(id => available.value.has(id))
  engraving.value = draft.engraving
  font.value = draft.font
  for (const kind of ['cover', 'boot'] as const) {
    const image = draft.artwork[kind]
    if (image && available.value.has(kind)) replaceArt(kind, { ...image, file: image.file, url: URL.createObjectURL(image.file) })
  }
}

let activation = 0
let restored = false
onActivated(async () => {
  const current = ++activation
  loadingDraft.value = true
  catalogError.value = false
  if (props.fresh || props.resumeDraft || props.recordId) resetForm()
  editLoadError.value = ''
  try {
    const entries = await readCatalog('products')
    if (current !== activation) return
    catalog.value = entries
  } catch {
    if (current !== activation) return
    catalogError.value = true
  }
  try {
    if (props.recordId) {
      const record = await loadOrderRecord(props.recordId)
      if (current !== activation) return
      if (record) restoreSnapshot(record.snapshot)
      else editLoadError.value = '原记录不存在，请返回列表重新选择。'
    } else if (props.resumeDraft || (!props.fresh && !restored)) {
      const draft = await loadOrderDraft()
      if (current !== activation) return
      restored = true
      if (draft) {
        activeDraftVersion = draft.draftVersion ?? null
        restoreSnapshot(draft)
      } else if (props.resumeDraft) editLoadError.value = '草稿已提交或已移除，请返回列表。'
    }
  } catch {
    if (current !== activation) return
    if (props.recordId) editLoadError.value = '无法读取原记录，请返回列表重试。'
    else previewError.value = '无法读取已保存的配置，可重新填写。'
  } finally {
    if (current === activation) loadingDraft.value = false
  }
})
onDeactivated(() => { activation += 1 })

function imageProblem(kind: ImageOption) {
  return fileError[kind] || (attempted.value && !artwork[kind] ? '请上传定制图片。' : '')
}

onBeforeUnmount(() => {
  for (const kind of ['cover', 'boot'] as const) {
    fileRequest[kind] += 1
    if (artwork[kind]) URL.revokeObjectURL(artwork[kind].url)
  }
})
</script>

<template>
  <div ref="fields" class="order-page" :inert="loadingDraft">
    <ContentPageHeader :title="title" description="选择已维护定制功能的商品，为指定客户配置专属方案。">
      <template v-if="fresh || resumeDraft || recordId" #actions>
        <ActionButton @click="router.push({ name: 'government-order-list' })">返回列表</ActionButton>
      </template>
    </ContentPageHeader>
    <p v-if="editLoadError" class="field-note error" role="alert">{{ editLoadError }}</p>
    <p v-if="catalogError" class="field-note error" role="alert">无法读取本地定制商品配置，可重新进入页面重试。</p>

    <SectionCard>
      <template #header><SectionHeader title="商品信息" /></template>
      <div class="form-grid product-info-grid">
        <div class="product-lookup" @focusout="leaveProductLookup">
          <div class="product-search">
            <FormControl
              id="government-product-search"
              :model-value="query"
              label="商品 Code"
              kind="search"
              required
              required-mark
              placeholder="输入商品 Code 或名称，如 1053744"
              :error="!product && (attempted || (productChecked && (!query.trim() || matches.length))) ? '请从搜索结果中选择商品。' : ''"
              @update:model-value="updateQuery"
              @keydown.enter.prevent="search"
            />
            <ActionButton variant="primary" class="search-button" @click="search">搜索</ActionButton>
          </div>
          <div v-if="product" class="product-result" role="status">
            <div><strong>{{ product.name }}</strong><span>{{ product.code }} · FA：{{ product.fa || '—' }}</span><span>{{ availableLabels ? '已维护的私定功能：' + availableLabels : '未维护私定' }}</span></div>
            <span class="selected-marker">已选择</span>
          </div>
          <template v-else-if="searched && matches.length">
            <div v-for="item in matches" :key="item.code" class="product-result">
              <div>
                <strong>{{ item.name }}</strong>
                <span>{{ item.code }} · FA：{{ item.fa }} · {{ maintainedFor(item.code).size ? '已维护私定' : '未维护私定' }}</span>
              </div>
              <ActionButton size="sm" :aria-label="`选择 ${item.code}`" @click="chooseProduct(item)">选择</ActionButton>
            </div>
          </template>
          <p v-else-if="searched" class="field-note" role="status">
            {{ query.trim() ? '未找到匹配商品。可试搜 POC-1053744 或 POC-1053745。' : '请输入商品 Code 或商品名称。' }}
          </p>
          <p v-else class="field-note">演示商品 Code 为 POC-1053744 和 POC-1053745。仅支持 FA 为{{ requiredProductFa }}的商品。</p>
        </div>
        <FormControl label="销售价" :model-value="product ? money(product.price) : ''" placeholder="选品后自动带出" readonly />
        <FormControl label="销售类型" model-value="企业专属商品" readonly />
      </div>
    </SectionCard>

    <SectionCard>
      <template #header><SectionHeader title="客户与页面有效期" /></template>
      <div class="form-grid customer-info-grid">
        <div class="customer-lookup">
          <FormControl
            id="government-lenovo-id"
            v-model="lenovoId"
            label="客户 LenovoID"
            required
            required-mark
            autocomplete="off"
            placeholder="例如 DEMO-10001"
            helper="填写客户 LenovoID 后可配置定制项目。"
            :error="missingCustomerId && !lenovoId.trim() ? '请输入客户 LenovoID。' : ''"
            @update:model-value="invalidateConfirmation"
            @blur="missingCustomerId = !lenovoId.trim()"
          />
          <div v-if="lenovoId.trim()" class="product-result" role="status">
            <div v-if="customer">
              <strong>{{ customer.name }}</strong>
              <span>{{ customer.code }} · {{ customer.type }} · {{ customer.status }}</span>
            </div>
            <p v-else class="field-note">未匹配到企业客户。可试用演示 ID DEMO-10001。</p>
          </div>
        </div>
        <fieldset class="validity-field" @focusout="leaveValidityRange">
          <legend><span class="range-required-mark" aria-hidden="true">*</span>页面有效期<span class="required">（必填）</span></legend>
          <div class="validity-range" :class="{ 'range-error': validityIssue }">
            <input
              id="government-valid-from" v-model="startsAt" class="range-input" type="datetime-local"
              aria-label="开始时间" aria-describedby="government-validity-note" :aria-invalid="rangeInvalidField === 'start'"
              required @input="invalidateConfirmation"
            />
            <span class="range-connector" aria-hidden="true">至</span>
            <input
              id="government-valid-until" v-model="expiresAt" class="range-input" type="datetime-local"
              aria-label="结束时间" aria-describedby="government-validity-note" :aria-invalid="rangeInvalidField === 'end'"
              required :min="startsAt" @input="invalidateConfirmation"
            />
          </div>
          <p id="government-validity-note" class="field-note" :class="{ error: validityIssue }" aria-live="polite">
            {{ validityIssue || '有效时段内客户可访问专属页面并重复下单。' }}
          </p>
        </fieldset>
      </div>
    </SectionCard>

    <SectionCard>
      <template #header><SectionHeader title="定制方案" /></template>
      <p v-if="!product" class="field-note" role="status">请先搜索并选择商品。</p>
      <p v-else-if="!eligibleProduct" class="field-note" role="status">仅支持 FA 为{{ requiredProductFa }}的商品，请重新选品。</p>
      <p v-else-if="!available.size" class="field-note" role="status">
        {{ maintenanceMessage }} <RouterLink to="/ai-product/private-customization/products">定制商品管理</RouterLink>
      </p>
      <div v-else class="customization">
        <p v-if="!lenovoId.trim()" class="field-note">请输入客户 LenovoID 后配置定制项目。</p>
        <fieldset>
          <legend>定制项目 <span class="required">（必填）</span></legend>
          <div class="choice-grid">
            <label v-for="option in options" :key="option.id" class="choice" :class="{ chosen: selected.includes(option.id), 'choice-disabled': !canConfigure || !available.has(option.id) }">
              <img :src="option.example" alt="" />
              <span class="choice-copy"><strong>{{ option.label }}</strong><span>{{ available.has(option.id) ? option.description : '该商品尚未维护此项' }}</span></span>
              <input
                :id="`government-option-${option.id}`"
                type="checkbox"
                :checked="selected.includes(option.id)"
                :disabled="!canConfigure || !available.has(option.id)"
                :aria-describedby="attempted && !selected.length ? 'government-option-error' : undefined"
                @change="toggleOption(option.id)"
              />
            </label>
          </div>
          <p v-if="attempted && !selected.length" id="government-option-error" class="field-note error" role="alert">请至少选择一项定制项目。</p>
        </fieldset>

        <div v-for="option in canConfigure ? imageOptions : []" :key="option.id" class="option-panel">
          <h3>{{ option.label }}</h3>
          <div class="detail-grid">
            <div class="option-fields">
              <div class="option-label">定制图片 <span class="required">（必填）</span></div>
              <div class="upload-result">
                <label class="upload-control">
                  <input
                    :id="`government-upload-${option.id}`"
                    class="file-input"
                    type="file"
                    accept="image/jpeg,image/png"
                    :aria-label="`${option.label}定制图片`"
                    :aria-invalid="!!imageProblem(option.id as ImageOption)"
                    :aria-describedby="`government-upload-guide-${option.id} government-upload-feedback-${option.id}`"
                    @change="upload(option.id as ImageOption, $event)"
                  />
                  <span>{{ artwork[option.id as ImageOption] ? '更换图片' : '上传图片' }}</span>
                </label>
                <template v-if="artwork[option.id as ImageOption]">
                  <span>{{ artwork[option.id as ImageOption]?.name }}</span>
                  <ActionButton size="sm" variant="ghost" @click="removeArt(option.id as ImageOption)">移除</ActionButton>
                </template>
              </div>
              <p :id="`government-upload-guide-${option.id}`" class="field-note">
                JPG / PNG，200 KB–5 MB，至少 1280 × 720 像素。
              </p>
              <p :id="`government-upload-feedback-${option.id}`" class="field-note" :class="{ error: imageProblem(option.id as ImageOption) }" aria-live="polite">
                {{ checking[option.id as ImageOption] ? '正在检查图片…' : imageProblem(option.id as ImageOption) }}
              </p>
            </div>
            <div class="preview-panel">
              <CustomizationPreview
                :kind="option.id"
                :art="artwork[option.id as ImageOption]"
                editable
                @move="moveArt(option.id as ImageOption, $event)"
              />
              <p v-if="artwork[option.id as ImageOption]" class="field-note preview-note">拖动图片，或用方向键调整位置。</p>
            </div>
          </div>
        </div>

        <div v-if="canConfigure && selected.includes('engrave')" class="option-panel">
          <h3>C 面刻字</h3>
          <div class="detail-grid">
            <div class="option-fields">
              <FormControl
                id="government-engraving"
                v-model="engraving"
                label="刻字内容"
                placeholder="输入客户确认的刻字文案"
                required
                :helper="`${Array.from(engraving).length} / 15`"
                :error="engravingError"
                @update:model-value="invalidateConfirmation"
              />
              <p v-if="engravingError" class="field-note">{{ Array.from(engraving).length }} / 15</p>
              <FormControl v-model="font" kind="select" label="字体" :options="fonts" @update:model-value="invalidateConfirmation" />
            </div>
            <div class="preview-panel">
              <CustomizationPreview kind="engrave" :engraving="engraving" :font="font" />
            </div>
          </div>
        </div>
      </div>
    </SectionCard>

    <SectionCard>
      <template #header><SectionHeader title="方案确认" /></template>
      <label class="confirmation">
        <input
          id="government-confirmed"
          type="checkbox"
          :checked="confirmed"
          :disabled="!canConfigure"
          required
          :aria-invalid="attempted && !confirmed"
          aria-describedby="government-confirmation-hint"
          @change="updateConfirmation"
        />
        <span>已与客户确认以上定制内容</span>
      </label>
      <p id="government-confirmation-hint" class="field-note" :class="{ error: attempted && !confirmed }">
        {{ attempted && !confirmed ? '确认提交前，请先与客户确认方案。' : '修改商品、客户、有效期或定制内容后，需重新确认。' }}
      </p>
      <p v-if="submitError" class="field-note error" role="alert">{{ submitError }}</p>
      <template #footer>
        <p v-if="previewError" class="field-note error preview-feedback" role="alert">{{ previewError }}</p>
        <p v-if="previewLink" class="field-note preview-feedback" role="status">
          浏览器拦截了新标签页。<a :href="previewLink" target="_blank" rel="noopener">打开商品详情预览</a>
        </p>
        <div class="actions">
          <ActionButton :loading="previewLoading" :disabled="!canConfigure || selectedImageLoading || submitting" @click="openProductPreview">保存并预览</ActionButton>
          <ActionButton variant="primary" :loading="submitting" :disabled="!canConfigure || selectedImageLoading || previewLoading" @click="submit">确认提交</ActionButton>
        </div>
      </template>
    </SectionCard>

  </div>
</template>

<style scoped>
.order-page { display: grid; gap: 16px; min-width: 0; container-type: inline-size; }
.order-page :deep(.field-input[readonly]) { background: var(--color-bg-subtle); box-shadow: none; }
.form-grid, .detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 0; }
.product-info-grid { grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr)); }
.customer-info-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
.product-lookup, .customer-lookup { min-width: 0; }
.product-search { display: grid; grid-template: auto 36px / minmax(0, 1fr) auto; gap: 8px; }
.product-search:has(.field-help) { grid-template-rows: auto 36px auto; }
.product-search :deep(.cs-form-control) { grid-column: 1; grid-row: 1 / -1; grid-template-rows: subgrid; }
.search-button { grid-column: 2; grid-row: 2; }
.validity-field { grid-column: auto; container-type: inline-size; }
.validity-field legend { margin-block-end: 8px; padding: 0; font-size: 13px; font-weight: 500; line-height: 1.5; }
.range-required-mark { margin-inline-end: 4px; color: var(--color-danger); }
.validity-range { box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; min-width: 0; min-height: 36px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); }
.validity-range:focus-within { border-color: var(--color-primary); box-shadow: var(--focus-ring); }
.validity-range.range-error { border-color: var(--color-danger); }
/* The page shell applies a standalone border and height to every native date input. */
.validity-field .validity-range .range-input {
  min-width: 0;
  width: 100%;
  height: 34px !important;
  min-height: 0 !important;
  border: 0 !important;
  border-radius: var(--radius-md) !important;
  background-color: transparent !important;
  box-shadow: none !important;
}
.validity-field .validity-range .range-input:focus-visible { outline: 1px solid var(--color-primary) !important; outline-offset: -2px; }
.range-connector { color: var(--color-text-secondary); font-size: 12px; }
@container (width < 1040px) {
  .product-info-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .product-lookup { grid-column: 1 / -1; }
  .customer-info-grid { grid-template-columns: minmax(0, 1fr); }
}
@container (width < 420px) {
  .validity-range { grid-template-columns: minmax(0, 1fr); }
  .range-connector { padding-inline: 12px; }
}
.product-result { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-block-start: 8px; padding: 12px 12px; border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); background: var(--color-bg-subtle); }
.product-result div { display: grid; gap: 4px; min-width: 0; }
.product-result span, .field-note, .required { color: var(--color-text-secondary); font-size: 12px; line-height: 1.5; }
.product-result .selected-marker { color: var(--color-primary); }
.field-note { margin: 4px 0 0; overflow-wrap: anywhere; }
.field-note:empty { display: none; }
.field-note.error { color: var(--color-danger); }
.customization, .option-fields { display: grid; gap: 12px; }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
legend { margin: 0 0 8px; padding: 0; }
legend, .option-label { color: var(--color-text); font-size: 13px; font-weight: 500; }
.required { font-weight: 400; }
.choice-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.choice { display: grid; grid-template-columns: 58px minmax(0, 1fr) auto; gap: 12px; align-items: start; min-height: 84px; padding: 12px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); cursor: pointer; }
.choice:not(.choice-disabled):hover, .choice.chosen { border-color: var(--color-primary); }
.choice.chosen { background: var(--color-primary-subtle); }
.choice:focus-within { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.choice img { width: 58px; height: 58px; border-radius: 8px; object-fit: cover; }
.choice.choice-disabled { opacity: .6; cursor: not-allowed; }
.choice-copy { display: grid; align-content: start; gap: 4px; color: var(--color-text); font-size: 13px; overflow-wrap: anywhere; }
.choice-copy span { color: var(--color-text-secondary); font-size: 12px; line-height: 1.45; }
.choice input, .confirmation input { width: 16px; height: 16px; margin: 4px 0 0; accent-color: var(--color-primary); box-shadow: none; }
.option-panel { display: grid; gap: 12px; min-width: 0; padding: 16px; border: 1px solid var(--color-border); border-radius: var(--radius-md); }
.option-panel h3 { margin: 0; color: var(--color-text); font-size: 14px; font-weight: 600; }
.option-fields { align-content: start; }
.file-input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.upload-control { position: relative; display: inline-flex; align-items: center; height: 36px; padding: 0 16px; border: 1px solid var(--color-border); border-radius: var(--radius-md); color: var(--color-text); background: var(--color-surface); font-size: 13px; cursor: pointer; }
.upload-control:hover { border-color: var(--color-primary); }
.upload-control:has([aria-invalid='true']) { border-color: var(--color-danger); }
.upload-control:focus-within { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.upload-result { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; overflow-wrap: anywhere; font-size: 12px; }
.preview-panel { min-width: 0; padding: 12px; border-radius: var(--radius-md); background: var(--color-bg-subtle); }
.preview-note { text-align: center; }
.confirmation { display: inline-flex; align-items: center; gap: 8px; color: var(--color-text); font-size: 13px; cursor: pointer; }
.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.preview-feedback { margin: 0 0 8px; text-align: end; }
@container (max-width: 950px) {
  .choice-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 620px) {
  .form-grid, .detail-grid, .choice-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
