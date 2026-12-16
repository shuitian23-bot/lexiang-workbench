<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import brandLogo from '@/assets/government-custom-order/storefront/lenovo.png'
import productImage from '@/assets/government-custom-order/boot-model.jpg'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import FormControl from '@/views/ai-product/primitives/FormControl.vue'
import CustomizationPreview from './CustomizationPreview.vue'
import TaskDialog from '../components/TaskDialog.vue'
import SalesProductPreview from './SalesProductPreview.vue'
import ProductCustomizationDetails from './ProductCustomizationDetails.vue'
import { formatDateTime, money, options, type Art, type ImageOption, type OptionId } from './configuration'
import { listingState, loadOrderRecord, loadProductDetailPreview, type OrderRecord, type ProductDetailSnapshot } from './previewStorage'

const route = useRoute()
const router = useRouter()
const status = shallowRef<'loading' | 'ready' | 'missing' | 'error'>('loading')
const preview = shallowRef<ProductDetailSnapshot>()
const artwork = shallowRef<Partial<Record<ImageOption, Art>>>({})
const showDetails = ref(false)
const activePhoto = ref<OptionId>()
const detailOption = ref<OptionId>()
const selectedServices = computed(() => options.filter(item => preview.value?.selected.includes(item.id)))
const previousTitle = document.title

const exclusive = computed(() => route.name === 'government-exclusive-product')
const heading = computed(() => exclusive.value ? '企业专属商品详情' : '商品详情预览')
const order = shallowRef<OrderRecord>()
const clock = ref(Date.now())
const reloadSnapshot = ref(0)
const checkout = computed(() => route.query.step === 'checkout')
const quantity = ref('1')
const quantityNumber = computed(() => Number(quantity.value))
const validQuantity = computed(() => Number.isSafeInteger(quantityNumber.value) && quantityNumber.value > 0)
const remark = ref('')
const checkoutNotice = ref('')
const checkoutError = ref('')
const checkingOrder = ref(false)
const checkoutTotal = computed(() => preview.value?.product && validQuantity.value
  ? money(preview.value.product.price * quantityNumber.value)
  : '—')
const purchaseSucceeded = ref(false)

function orderingIssue(record: OrderRecord | undefined, now: number) {
  if (record?.status !== 'approved') return '方案尚未通过审核。'
  if (listingState(record, now) === 'disabled') return '商品已停用，暂不可下单。'
  const start = Date.parse(record.snapshot.startsAt || '')
  const end = Date.parse(record.snapshot.expiresAt || '')
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '商品尚未设置有效期。'
  if (now < start) return '页面尚未生效，暂不可下单。'
  if (now >= end) return '页面已过期，暂不可下单。'
  return ''
}

const unavailable = computed(() => exclusive.value ? orderingIssue(order.value, clock.value) : '')

function openDetails() {
  detailOption.value = activePhoto.value ?? selectedServices.value[0]?.id
  showDetails.value = true
}

async function openCheckout() {
  if (!validQuantity.value || unavailable.value) return
  await router.push({ path: route.path, query: { step: 'checkout', quantity: quantity.value } })
  await nextTick()
  document.getElementById('checkout-quantity')?.focus()
}

function returnToProduct() {
  void router.replace({ path: route.path })
}

watch(() => [route.path, route.query.step, route.query.quantity], () => {
  purchaseSucceeded.value = false
  checkoutNotice.value = ''
  checkoutError.value = ''
  remark.value = ''
  if (checkout.value) {
    const count = Number(route.query.quantity)
    quantity.value = String(Number.isSafeInteger(count) && count > 0 ? count : 1)
  }
}, { immediate: true })
watch(quantity, () => {
  if (!purchaseSucceeded.value) return
  checkoutNotice.value = ''
  purchaseSucceeded.value = false
})
const timer = window.setInterval(() => {
  if (exclusive.value) clock.value = Date.now()
}, 1000)

async function submitPurchase() {
  if (checkingOrder.value) return
  purchaseSucceeded.value = false
  checkoutNotice.value = ''
  checkoutError.value = ''
  const amount = Number(quantity.value)
  if (!Number.isSafeInteger(amount) || amount < 1) {
    checkoutError.value = '请输入大于 0 的整数数量。'
    return
  }
  checkingOrder.value = true
  try {
    if (exclusive.value) {
      const previousRevision = order.value?.snapshotRevision
      order.value = await loadOrderRecord(String(route.params.previewId))
      clock.value = Date.now()
      if (unavailable.value) return
      if (order.value?.snapshotRevision !== previousRevision) {
        reloadSnapshot.value++
        checkoutNotice.value = '销售已更新方案，请核对最新商品信息后再次提交。'
        return
      }
    } else if (!await loadProductDetailPreview(String(route.params.previewId))) {
      preview.value = undefined
      status.value = 'missing'
      return
    }
    purchaseSucceeded.value = true
    checkoutNotice.value = `采购单已模拟提交，数量 ${amount} 件。`
  } catch {
    checkoutNotice.value = '无法核对商品状态，请重试。'
  } finally {
    checkingOrder.value = false
  }
}

watch([preview, heading, checkout], ([value, title, purchasing]) => {
  const label = purchasing ? '确认采购信息' : title
  document.title = value?.product ? `${value.product.name} · ${label}` : label
}, { immediate: true })
onBeforeUnmount(() => {
  document.title = previousTitle
  window.clearInterval(timer)
})

watch([() => String(route.params.previewId), exclusive, reloadSnapshot], async ([id, isExclusive], _, onCleanup) => {
  let current = true
  const urls: string[] = []
  onCleanup(() => {
    current = false
    urls.forEach(url => URL.revokeObjectURL(url))
  })
  activePhoto.value = undefined
  showDetails.value = false
  status.value = 'loading'
  preview.value = undefined
  artwork.value = {}
  order.value = undefined
  checkoutError.value = ''
  try {
    const record = isExclusive ? await loadOrderRecord(id) : undefined
    const snapshot = isExclusive
      ? record?.status === 'approved' ? record.snapshot : undefined
      : await loadProductDetailPreview(id)
    if (!current) return
    order.value = record
    if (!snapshot) {
      status.value = 'missing'
      return
    }
    const images: Partial<Record<ImageOption, Art>> = {}
    for (const kind of ['cover', 'boot'] as const) {
      const image = snapshot.artwork[kind]
      if (!image) continue
      const url = URL.createObjectURL(image.file)
      urls.push(url)
      images[kind] = { name: image.name, position: image.position, url }
    }
    artwork.value = images
    preview.value = snapshot
    status.value = 'ready'
  } catch {
    if (current) status.value = 'error'
  }
}, { immediate: true })
</script>

<template>
  <SalesProductPreview
    v-if="preview && !exclusive && !checkout"
    :key="String(route.params.previewId)"
    v-model:quantity="quantity"
    :preview="preview"
    :artwork="artwork"
    :valid-quantity="validQuantity"
    @purchase="openCheckout"
  />
  <div v-else class="government-product-preview" :class="{ checkout }">
    <header class="preview-header">
      <div class="preview-width header-content">
        <img :src="brandLogo" alt="Lenovo 联想" />
        <span>政教及大企业</span>
      </div>
    </header>

    <main class="preview-width preview-content">
      <form v-if="preview && checkout" class="checkout-form" @submit.prevent="submitPurchase">
        <div class="order-heading">
          <h1>确认采购信息</h1>
          <p>核对采购企业、商品及数量后，提交模拟采购单。</p>
        </div>

        <section class="order-panel" aria-labelledby="purchase-company">
          <h2 id="purchase-company">采购企业</h2>
          <dl class="buyer-meta">
            <div><dt>企业名称</dt><dd>{{ preview.customer || '未匹配' }}</dd></div>
            <div><dt>客户 LenovoID</dt><dd>{{ preview.lenovoId || '—' }}</dd></div>
          </dl>
        </section>

        <section class="order-panel" aria-labelledby="purchase-product">
          <h2 id="purchase-product">商品清单</h2>
          <div class="order-line-head"><span>商品信息</span><span>销售价</span></div>
          <div class="order-line">
            <img v-if="preview.product" :src="productImage" alt="" />
            <div class="order-item">
              <strong>{{ preview.product?.name || '尚未选择商品' }}</strong>
              <small>{{ preview.product?.specs }}</small>
              <small>商品 Code {{ preview.product?.code || '—' }}</small>
            </div>
            <strong class="order-unit">{{ preview.product ? money(preview.product.price) : '—' }}</strong>
          </div>
          <dl class="order-services">
            <dt>专属定制</dt>
            <dd>{{ selectedServices.map(item => item.label).join('、') || '未选择定制服务' }}</dd>
          </dl>
        </section>

        <section class="order-panel" aria-labelledby="purchase-options">
          <h2 id="purchase-options">采购信息</h2>
          <div class="order-inputs">
            <FormControl id="checkout-quantity" v-model="quantity" label="采购数量" kind="number" min="1" step="1" required :error="checkoutError" />
            <FormControl v-model="remark" label="采购备注（选填）" kind="textarea" placeholder="填写交付等需求" />
          </div>
          <p v-if="unavailable" class="order-feedback" role="status">{{ unavailable }}</p>
          <p v-else-if="checkoutNotice" class="order-feedback" :class="{ succeeded: purchaseSucceeded }" role="status">{{ checkoutNotice }}</p>
        </section>

        <footer class="checkout-actions">
          <ActionButton class="back-button" @click="returnToProduct">返回商品详情</ActionButton>
          <div class="checkout-total"><span>商品合计</span><strong>{{ checkoutTotal }}</strong></div>
          <ActionButton class="submit-button" type="submit" variant="primary" :loading="checkingOrder" :disabled="!!unavailable">提交采购单</ActionButton>
        </footer>
      </form>

      <template v-else-if="preview">
        <p class="product-crumb">企业专属商品详情</p>
        <div class="product-overview">
          <section class="product-gallery" aria-label="商品图片">
            <div class="product-photo">
              <CustomizationPreview
                v-if="activePhoto"
                :kind="activePhoto"
                :art="activePhoto === 'engrave' ? undefined : artwork[activePhoto]"
                :engraving="preview.engraving"
                :font="preview.font"
              />
              <img v-else-if="preview.product" :src="productImage" :alt="preview.product.name" />
            </div>
            <div class="gallery-thumbs">
              <button type="button" :aria-pressed="!activePhoto" @click="activePhoto = undefined">
                <img :src="productImage" alt="" /><span>商品主图</span>
              </button>
              <button v-for="item in selectedServices" :key="item.id" type="button" :aria-pressed="activePhoto === item.id" @click="activePhoto = item.id">
                <img :src="item.example" alt="" /><span>{{ item.label }}</span>
              </button>
            </div>
          </section>

          <section class="product-copy" aria-label="专属商品信息">
            <h1>{{ preview.product?.name || '尚未选择商品' }}</h1>
            <dl class="product-facts">
              <div><dt>商品配置</dt><dd>{{ preview.product?.specs || '—' }}</dd></div>
              <div><dt>商品 Code</dt><dd>{{ preview.product?.code || '—' }}</dd></div>
              <div><dt>适用客户</dt><dd>{{ preview.customer || '未匹配' }}</dd></div>
              <div><dt>客户 LenovoID</dt><dd>{{ preview.lenovoId || '—' }}</dd></div>
              <div class="validity"><dt>页面有效期</dt><dd>{{ formatDateTime(preview.startsAt) }} 至 {{ formatDateTime(preview.expiresAt) }}</dd></div>
            </dl>

            <div class="custom-summary">
              <div>
                <h2>企业专属外观定制</h2>
                <p>{{ selectedServices.map(item => item.label).join('、') || '未选择定制服务' }}</p>
              </div>
              <ActionButton size="sm" aria-haspopup="dialog" @click="openDetails">查看定制详情</ActionButton>
            </div>
          </section>
        </div>

        <footer class="product-bar">
          <div class="preview-width product-bar-inner">
            <p v-if="unavailable" class="availability unavailable" role="status">{{ unavailable }}</p>
            <p v-else class="availability">有效时段内可重复下单。</p>
            <div class="purchase-price"><span>销售价</span><strong>{{ preview.product ? money(preview.product.price) : '—' }}</strong></div>
            <div v-if="!unavailable" class="buy-controls">
              <label class="visually-hidden" for="buy-count">采购数量</label>
              <div class="stepper">
                <button type="button" aria-label="减少数量" :disabled="!validQuantity || quantityNumber <= 1" @click="quantity = String(quantityNumber - 1)">−</button>
                <input id="buy-count" v-model="quantity" type="number" min="1" step="1" />
                <button type="button" aria-label="增加数量" :disabled="quantityNumber >= Number.MAX_SAFE_INTEGER" @click="quantity = String(validQuantity ? quantityNumber + 1 : 1)">＋</button>
              </div>
              <ActionButton variant="primary" :disabled="!validQuantity" @click="openCheckout">立即购买</ActionButton>
            </div>
          </div>
        </footer>

        <TaskDialog v-if="showDetails" open title="企业专属定制详情" wide @close="showDetails = false">
          <div class="details-layout">
            <div v-if="selectedServices.length" class="details-options" role="group" aria-label="已选定制服务">
              <p>定制服务 <span>已选 {{ selectedServices.length }} 项</span></p>
              <button
                v-for="item in selectedServices" :key="item.id"
                type="button" :aria-pressed="detailOption === item.id" @click="detailOption = item.id"
              >
                <img :src="item.example" alt="" />
                <span>{{ item.label }}</span>
              </button>
            </div>
            <ProductCustomizationDetails :preview="preview" :artwork="artwork" :option-id="detailOption" />
          </div>
          <template #footer><ActionButton @click="showDetails = false">关闭</ActionButton></template>
        </TaskDialog>
      </template>
      <section v-else class="order-panel">
        <h1>{{ status === 'loading' ? '正在加载商品详情' : '无法打开商品预览' }}</h1>
        <p v-if="status !== 'loading'" class="availability">
          {{ status === 'missing' ? (exclusive ? '方案尚未审核通过，或本浏览器没有对应记录。' : '此预览已过期或未在当前浏览器生成。请回到配置页重新预览。') : '暂时无法读取预览。请刷新重试，或回到配置页重新预览。' }}
        </p>
      </section>
    </main>
  </div>
</template>

<style scoped>
:global(html[data-product='leaibot']:has(.government-product-preview)),
:global(html[data-product='leaibot'] body:has(.government-product-preview)) {
  min-width: 0;
  max-width: 100vw;
}
.government-product-preview {
  --order-accent: #bf320e;
  --order-accent-hover: #a7290e;
  --order-sticky-shadow: 0 -2px 10px rgb(0 0 0 / 5%);
  --order-overview-gap: 60px;
  width: 100%;
  height: 100dvh;
  overflow: auto;
  color: var(--color-text);
  background: var(--color-surface);
}
.government-product-preview.checkout { background: var(--color-bg); }
.preview-width { width: min(1200px, calc(100% - 48px)); margin-inline: auto; }
.preview-header { border-bottom: 1px solid var(--color-border-subtle); background: var(--color-surface); }
.header-content { display: flex; align-items: center; gap: 20px; min-height: 64px; font-size: 14px; }
.header-content img { display: block; width: 128px; height: auto; }
.preview-content { padding-block: 24px 48px; }
h1 { margin: 0; font-size: clamp(24px, 2vw, 30px); line-height: 1.35; overflow-wrap: anywhere; }
h2 { margin: 0; font-size: 16px; line-height: 1.4; }
.product-crumb { margin: 0 0 20px; font-size: 12px; color: var(--color-text-secondary); }
.product-overview { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--order-overview-gap); }
.product-photo { display: grid; place-items: center; min-height: 330px; }
.product-photo > img { display: block; width: min(100%, 430px); aspect-ratio: 360 / 260; object-fit: contain; }
.gallery-thumbs { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.gallery-thumbs button {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: 4px;
  background: var(--color-surface);
  color: var(--color-text);
  font-size: 12px;
  cursor: pointer;
}
.gallery-thumbs button[aria-pressed='true'] { border-color: var(--color-primary); color: var(--color-primary-active); }
.gallery-thumbs img { display: block; width: 56px; height: 44px; object-fit: contain; }
.product-copy { padding-block: 12px; min-width: 0; }
.product-facts, .buyer-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 24px 0; }
.product-facts { padding: 20px 0; border-block: 1px solid var(--color-border-subtle); }
.product-facts dt, .buyer-meta dt { color: var(--color-text-secondary); font-size: 12px; margin-bottom: 4px; }
.product-facts dd, .buyer-meta dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.validity { grid-column: 1 / -1; }
.custom-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px;
  color: var(--color-text);
  background: var(--color-primary-subtle);
  border: 1px solid var(--color-primary-border);
  border-radius: 4px;
}
.custom-summary p { margin: 4px 0 0; color: var(--color-text-secondary); font-size: 13px; }
.custom-summary .cs-action-button { flex-shrink: 0; }
.details-layout { display: grid; grid-template-columns: minmax(172px, 25%) minmax(0, 1fr); gap: 20px; }
.details-layout > :only-child { grid-column: 1 / -1; }
.details-options { display: flex; flex-direction: column; gap: 8px; padding-right: 16px; border-right: 1px solid var(--color-border-subtle); }
.details-options p { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; margin: 0 0 4px; font-weight: 600; }
.details-options p span { padding: 4px 8px; color: var(--color-primary-active); background: var(--color-primary-subtle); border-radius: 4px; font-size: 12px; }
.details-options button { display: flex; align-items: center; gap: 12px; padding: 8px; border: 1px solid var(--color-border); border-radius: 4px; background: var(--color-surface); color: var(--color-text); text-align: left; cursor: pointer; }
.details-options button[aria-pressed='true'] { color: var(--color-primary-active); border-color: var(--color-primary-border); background: var(--color-primary-subtle); }
.details-options img { width: 42px; height: 42px; border-radius: 4px; object-fit: cover; }
.product-bar, .checkout-actions {
  position: fixed;
  inset: auto 0 0;
  z-index: 2;
  background: var(--color-surface);
  border-top: 1px solid var(--color-border);
  box-shadow: var(--order-sticky-shadow);
}
.product-bar-inner, .checkout-actions { display: flex; align-items: center; gap: 20px; min-height: 74px; }
.availability { margin: 0 auto 0 0; font-size: 13px; color: var(--color-text-secondary); }
.unavailable, .order-feedback { color: var(--order-accent); }
.purchase-price, .checkout-total { display: flex; align-items: baseline; gap: 8px; }
.purchase-price strong, .checkout-total strong { font-size: 24px; line-height: 1; white-space: nowrap; }
.buy-controls, .stepper { display: flex; align-items: center; }
.buy-controls { gap: 12px; }
.stepper { border: 1px solid var(--color-text-disabled); border-radius: 4px; height: 36px; }
.stepper button, .stepper input { padding: 0; background: var(--color-surface); border: 0; height: 100%; text-align: center; color: inherit; }
.stepper button { width: 30px; cursor: pointer; }
.stepper button:disabled { color: var(--color-text-disabled); cursor: default; }
.stepper input { width: 44px; border-inline: 1px solid var(--color-text-disabled); border-radius: 0; appearance: textfield; }
.stepper input::-webkit-inner-spin-button { appearance: none; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.checkout-form { display: grid; gap: 16px; }
.order-heading, .order-panel { padding: 20px 24px; background: var(--color-surface); border: 1px solid var(--color-border-subtle); }
.order-heading { border-top: 3px solid var(--order-accent); }
.order-heading p { margin: 4px 0 0; color: var(--color-text-secondary); font-size: 13px; }
.buyer-meta { margin: 16px 0 0; }
.order-line-head, .order-line { display: grid; align-items: center; column-gap: 16px; }
.order-line-head { grid-template-columns: 1fr auto; margin-top: 16px; padding: 8px 12px; background: var(--color-bg); color: var(--color-text-secondary); font-size: 12px; }
.order-line { grid-template-columns: auto 1fr auto; padding: 16px 12px; }
.order-line img { width: 96px; aspect-ratio: 4 / 3; object-fit: contain; }
.order-item { display: grid; min-width: 0; gap: 4px; overflow-wrap: anywhere; }
.order-item small { color: var(--color-text-secondary); }
.order-unit { color: var(--order-accent); white-space: nowrap; }
.order-services { display: flex; gap: 16px; margin: 0; padding: 12px; background: var(--color-bg-subtle); font-size: 13px; }
.order-services dt { color: var(--color-text-secondary); flex-shrink: 0; }
.order-services dd { margin: 0; }
.order-inputs { display: grid; grid-template-columns: minmax(140px, 220px) minmax(0, 1fr); align-items: start; gap: 24px; margin-top: 16px; }
.order-feedback { margin: 16px 0 0; padding: 12px 12px; background: var(--color-danger-subtle); }
.order-feedback.succeeded { color: var(--color-success); background: var(--color-success-subtle); }
.checkout-actions { padding-inline: max(24px, calc((100% - 1200px) / 2)); justify-content: flex-end; }
.checkout-actions .back-button { margin-right: auto; }
.checkout-total strong { color: var(--order-accent); }
.checkout-actions .submit-button:not(:disabled) { background: var(--order-accent); border-color: var(--order-accent); }
.checkout-actions .submit-button:not(:disabled):hover { background: var(--order-accent-hover); border-color: var(--order-accent-hover); }
@media (max-width: 720px) {
  .preview-width { width: calc(100% - 28px); }
  .header-content { min-height: 52px; gap: 12px; }
  .header-content img { width: 108px; }
  .preview-content { padding: 14px 0 calc(132px + env(safe-area-inset-bottom)); }
  .product-crumb { margin-bottom: 12px; }
  .product-overview { grid-template-columns: minmax(0, 1fr); gap: 20px; }
  .product-photo { min-height: 220px; }
  .product-photo > img { max-height: 230px; }
  .product-facts { gap: 12px; margin-top: 16px; }
  .product-bar-inner { flex-wrap: wrap; gap: 12px 12px; justify-content: space-between; padding: 10px 0 calc(10px + env(safe-area-inset-bottom)); }
  .product-bar-inner .availability { flex: 0 0 100%; }
  .purchase-price, .checkout-total { display: grid; gap: 4px; font-size: 12px; }
  .purchase-price strong, .checkout-total strong { font-size: 18px; }
  .buy-controls { gap: 8px; }
  .stepper button { width: 25px; }
  .stepper input { width: 34px; }
  .order-heading, .order-panel { padding: 16px; }
  .order-line-head { display: none; }
  .order-line { grid-template-columns: auto minmax(0, 1fr); padding: 12px 0; gap: 4px 12px; }
  .order-line img { grid-row: span 2; width: 68px; }
  .order-unit { grid-column: 2; }
  .order-inputs { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .details-layout { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .details-options { flex-direction: row; flex-wrap: wrap; padding: 0; border: 0; }
  .details-options p { width: 100%; }
  .details-options img { display: none; }
  .checkout-actions { min-height: 60px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom)); gap: 12px; }
}
@media (max-width: 360px) {
  .checkout-actions { display: grid; grid-template-columns: 1fr auto; gap: 8px 12px; }
  .checkout-actions .back-button { grid-column: 1 / -1; }
  .checkout-total { margin-left: 0; }
  .custom-summary { flex-wrap: wrap; }
}
</style>
