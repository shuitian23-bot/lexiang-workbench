<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { pocSessionStorage } from '@/services/pocStorage'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import TaskDialog from '../components/TaskDialog.vue'
import ProductCustomizationDetails from './ProductCustomizationDetails.vue'
import CustomizationPreview from './CustomizationPreview.vue'
import { formatDateTime, money, options, type Art, type ImageOption, type OptionId } from './configuration'
import { loadOrderDraft, type ProductDetailSnapshot } from './previewStorage'
import hero from '@/assets/government-custom-order/storefront/thinkpad.png'
import logo from '@/assets/government-custom-order/storefront/lenovo.png'
import badge from '@/assets/government-custom-order/storefront/windows.png'
import customIcon from '@/assets/government-custom-order/storefront/customize.png'
import truck from '@/assets/government-custom-order/storefront/truck.png'
import consult from '@/assets/government-custom-order/storefront/consult.png'
import phone from '@/assets/government-custom-order/storefront/phone.png'
import project from '@/assets/government-custom-order/storefront/project.png'
import shareIcon from '@/assets/government-custom-order/storefront/share.png'
import front from '@/assets/government-custom-order/boot-model.jpg'

const props = defineProps<{ preview: ProductDetailSnapshot; artwork: Partial<Record<ImageOption, Art>>; validQuantity: boolean }>()
const quantity = defineModel<string>('quantity', { required: true })
defineEmits<{ purchase: [] }>()
const route = useRoute()
const router = useRouter()
const store = ref<HTMLElement>()
const selected = computed(() => options.filter(item => props.preview.selected.includes(item.id)))
const slides = computed(() => [
  { name: '商品正面', image: hero }, { name: '开机外观', image: front },
  ...selected.value.map(item => ({ name: item.label, image: '', kind: item.id }))
])
const slide = ref(0)
const current = computed(() => slides.value[slide.value] || slides.value[0])
const groups = computed(() => [
  { label: '操作系统', items: ['Windows 10 家庭中文版', 'Windows 10 专业版'], selected: 0 },
  { label: '选择系列', items: ['至轻之作', '折叠时代(无法选择样式)'], selected: 0 },
  { label: '选择服务', items: ['延长1年基础保修（T/X/A）　¥329', '延长1年基础保修（上门）　¥249', 'ThinkPad 电池延长1年　¥299'], selected: 0 },
  { label: '选择配置', items: ['【新品】i7/16GB/512GB/WIFI/FHD', '【新品】i5/16GB/512GB/4G/FHD', props.preview.product?.specs || '待选商品'], selected: 2 }
])
const tabs = ['概述', '详情', '规格参数', '评价', '服务支持'] as const
type Tab = typeof tabs[number]
const activeTab = ref<Tab>('概述')
const info = ref('')
const detail = ref(false)
const detailOption = ref<OptionId>()
const editMessage = ref('')
function openDetails() {
  detailOption.value = selected.value[0]?.id
  editMessage.value = ''
  detail.value = true
}
const favorite = ref(false)
const toast = ref('')
let noticeTimer: number
function notify(message: string) {
  clearTimeout(noticeTimer)
  toast.value = message
  noticeTimer = window.setTimeout(() => { toast.value = '' }, 2200)
}
onMounted(() => {
  const marker = 'viewed-sales-preview-' + route.params.previewId
  if (!pocSessionStorage.getItem(marker)) {
    pocSessionStorage.setItem(marker, '1')
    notify('私定需求已保存')
  }
})
onBeforeUnmount(() => clearTimeout(noticeTimer))
function jump(tab: Tab) {
  if (tab === '详情') {
    openDetails()
    return
  }
  activeTab.value = tab
  if (tab === '概述') store.value?.scrollTo({ top: 0 })
  else document.getElementById('sales-' + tab)?.scrollIntoView({ block: 'start' })
}
async function edit() {
  try {
    const draft = await loadOrderDraft()
    if (draft?.draftVersion === route.params.previewId) await router.push({ name: 'government-order-draft' })
    else editMessage.value = '请回到生成此预览的「政企私定下单」标签页修改方案。'
  } catch { editMessage.value = '暂时无法读取草稿，请重试。' }
}
async function share() {
  try { await navigator.clipboard.writeText(location.href); notify('预览链接已复制，可在本浏览器打开') }
  catch { info.value = location.href }
}
const search = ref('')
function searchProduct() {
  const term = search.value.trim().toLowerCase()
  if (!term) return
  const product = props.preview.product
  if (product && [product.name, product.code, product.specs].some(value => value.toLowerCase().includes(term))) jump('规格参数')
  else notify('当前预览中没有匹配的商品')
}
const rail = [{ title: '在线咨询', icon: consult }, { title: '咨询热线', icon: phone }, { title: '项目合作', icon: project }, { title: '分享', icon: shareIcon }]
</script>

<template>
  <main ref="store" class="sales-store">
    <header class="store-head">
      <div class="utility"><div class="mast-width"><div><span v-for="name in ['联想首页','商城','消费产品','企业购','政教及大企业','服务','品牌','AI终端','下载APP']" :key="name">{{ name }}</span></div><span>门店　会员　社区　注册 | 登录　 ▯</span></div></div>
      <div class="mast mast-width">
        <img :src="logo" alt="Lenovo 联想" />
        <div class="mast-links"><span v-for="name in ['定制&提报商机有礼','回收','租赁','资产管理软件','积分商城','会员权益','企业账期']" :key="name">{{ name }}<sup v-if="name === '资产管理软件'">免费</sup></span></div>
        <form role="search" @submit.prevent="searchProduct"><span class="search-icon" aria-hidden="true"></span><input v-model="search" aria-label="搜索商品" placeholder="政府补贴20%" /><button>搜索</button><small>注册享2000元礼券　♔</small></form>
      </div>
      <div class="subnav page-width">
        <h1>首页 &gt; 商品详情 &gt; {{ preview.product?.name || '待选商品' }}</h1>
        <nav aria-label="商品详情导航"><button v-for="tab in tabs" :key="tab" :class="{ active: activeTab === tab }" @click="jump(tab)">{{ tab }}</button></nav>
      </div>
    </header>
    <div class="page-width">
      <div class="product-layout">
        <section class="gallery" aria-label="商品图片">
          <div class="photo">
            <img v-if="current.image" :src="current.image" :alt="current.name" />
            <CustomizationPreview v-else-if="'kind' in current" :kind="current.kind" :engraving="preview.engraving" :font="preview.font" :art="current.kind === 'engrave' ? undefined : artwork[current.kind]" />
          </div>
          <div class="dots"><button v-for="(item, index) in slides" :key="item.name" :aria-label="item.name" :aria-pressed="slide === index" @click="slide = index"><i /></button></div>
          <div class="gallery-meta"><span>商品编号： {{ preview.product?.code || '—' }}</span><button :aria-pressed="favorite" @click="favorite = !favorite">{{ favorite ? '♥ 已收藏' : '♡ 收藏' }}</button><button @click="share">♧ 分享有礼</button><img :src="badge" alt="认证 Windows 10 Pro" /></div>
        </section>
        <section class="choices" aria-label="商品配置">
          <div class="promises"><span v-for="label in ['联想自营','联想发货&售后','7天无忧退换']" :key="label">ⓥ　{{ label }}</span><button @click="jump('服务支持')">服务说明　›</button></div>
          <section v-for="group in groups" :key="group.label" class="choice-group">
            <h2>{{ group.label }}</h2>
            <div class="choice-grid">
              <div v-for="(item, index) in group.items" :key="item" class="option" :class="{ selected: group.selected === index, muted: group.label === '选择系列' && index === 1 }">{{ item }}<span v-if="group.label === '选择服务'" aria-hidden="true">﹀</span></div>
            </div>
          </section>
          <section class="choice-group">
            <h2>政企专属外观定制</h2>
            <div class="custom">
              <img :src="customIcon" alt="" />
              <button class="custom-info" aria-label="查看外观定制详情" aria-haspopup="dialog" @click="openDetails">
                <b>企业专属外观定制</b>
                <span>{{ selected.length ? '已选：' + selected.map(item => item.label).join('、') : '让每一台终端，都成为企业品牌与文化的延伸。' }}</span>
              </button>
              <button class="blue modify" aria-haspopup="dialog" @click="openDetails">{{ selected.length ? '重选' : '外观定制' }}</button>
            </div>
          </section>
          <section class="choice-group"><h2>选择搭售</h2><div class="choice-grid"><div class="option selected">延长保修服务</div><div class="option">企业部署服务</div></div></section>
        </section>
      </div>
      <section id="sales-规格参数" class="additional"><h2>规格参数</h2><dl>
        <dt>商品名称</dt><dd>{{ preview.product?.name || '—' }}</dd><dt>商品 Code</dt><dd>{{ preview.product?.code || '—' }}</dd>
        <dt>配置</dt><dd>{{ preview.product?.specs || '—' }}</dd><dt>适用客户</dt><dd>{{ preview.customer || '未匹配' }}</dd><dt>客户 LenovoID</dt><dd>{{ preview.lenovoId || '—' }}</dd><dt>页面有效期</dt><dd>{{ formatDateTime(preview.startsAt) }} 至 {{ formatDateTime(preview.expiresAt) }}</dd>
      </dl></section>
      <section id="sales-评价" class="additional"><h2>评价</h2><p>暂无商品评价。</p></section>
      <section id="sales-服务支持" class="additional"><h2>服务支持</h2><p>如需确认配送、保修或批量采购，请联系负责此方案的销售。</p></section>
    </div>
    <aside class="tools" aria-label="商品服务"><button v-for="item in rail" :key="item.title" @click="item.title === '分享' ? share() : jump('服务支持')"><img :src="item.icon" alt="" />{{ item.title }}</button><button aria-label="回到顶部" @click="jump('概述')"><i /></button></aside>
    <footer class="buy-bar"><div class="page-width bar-inner">
      <div class="delivery"><img :src="truck" alt="" /><div>有货，配送至　<span>北京市海淀区</span><small>具体配送时间以订单确认为准</small></div></div>
      <div class="purchase"><div class="count"><div><button aria-label="减少数量" :disabled="!validQuantity || Number(quantity) <= 1" @click="quantity = String(Number(quantity) - 1)">−</button><input v-model="quantity" aria-label="采购数量" type="text" inputmode="numeric" /><button aria-label="增加数量" :disabled="Number(quantity) >= Number.MAX_SAFE_INTEGER" @click="quantity = String(validQuantity ? Number(quantity) + 1 : 1)">＋</button></div><button class="link" @click="jump('服务支持')">多台采购询价</button></div>
        <div class="pricing"><span>企业专属采购价格</span><div>销售价　<strong>{{ preview.product ? money(preview.product.price) : '待选商品' }}</strong></div></div><button class="blue buy" :disabled="!validQuantity" @click="$emit('purchase')">立即购买</button>
      </div>
    </div></footer>
    <p v-if="toast" class="toast" role="status">{{ toast }}</p>
    <TaskDialog v-if="detail" open title="企业专属外观定制" @close="detail = false">
      <p class="detail-intro">选择需要的服务，提交后由政教及大企业顾问确认可行性、报价与交付周期。</p>
      <div class="detail-summary">
        <h3>定制服务</h3>
        <span>已选 {{ selected.length }} 项</span>
      </div>
      <div v-if="selected.length > 1" class="detail-options" role="group" aria-label="已选定制服务">
        <button
          v-for="item in selected" :key="item.id" type="button"
          :aria-pressed="detailOption === item.id" @click="detailOption = item.id"
        >{{ item.label }}</button>
      </div>
      <ProductCustomizationDetails :preview="preview" :artwork="artwork" :option-id="detailOption" show-service-copy />
      <p v-if="editMessage" class="edit-message" role="status">{{ editMessage }}</p>
      <template #footer>
        <ActionButton @click="detail = false">取消</ActionButton>
        <ActionButton variant="primary" @click="edit">前往重选</ActionButton>
      </template>
    </TaskDialog>
    <TaskDialog v-if="info" open title="商品详情预览" @close="info = ''"><p>{{ info }}</p></TaskDialog>
  </main>
</template>
<style scoped>
:global(html[data-product='leaibot']:has(.sales-store)),
:global(html[data-product='leaibot'] body:has(.sales-store)) { min-width: 0; max-width: 100vw; }
.sales-store {
  --shop-blue: #287cff;
  --shop-rule: #c4c4c4;
  --shop-utility-text: #cdcdcd;
  --shop-utility-bg: #414249;
  --shop-search-badge: linear-gradient(100deg, #4c72f6, #60a2ff);
  --shop-header-shadow: 0 2px 6px #0003;
  --shop-tools-shadow: 0 0 9px #0002;
  --shop-buybar-shadow: 0 -5px 18px #3757700c;
  --shop-toast-surface: #0008;
  --shop-bottom-clearance: 110px;
  color: var(--color-text);
  background: white;
  height: 100dvh;
  width: 100%;
  overflow: auto;
  padding-bottom: var(--shop-bottom-clearance);
  font: 14px/1.45 "PingFang SC", "Microsoft YaHei", Arial, sans-serif;
}
.sales-store *, .sales-store { box-sizing: border-box; }
.sales-store button:where(:not(.cs-action-button)), .sales-store input { font: inherit; color: inherit; }
.sales-store button:where(:not(.cs-action-button)) { cursor: pointer; border: 0; padding: 0; background: none; }
.sales-store button:focus-visible, .sales-store input:focus-visible { outline: 2px solid var(--shop-blue); outline-offset: 2px; }
.sales-store button:disabled { color: var(--color-text-disabled); cursor: default; }
.page-width { width: min(1200px, calc(100% - 48px)); margin-inline: auto; }
.mast-width { width: min(1600px, calc(100% - 48px)); margin-inline: auto; }
.store-head { position: sticky; top: 0; z-index: 4; background: white; box-shadow: var(--shop-header-shadow); }
.utility { color: var(--shop-utility-text); background: var(--shop-utility-bg); font-size: 13px; }
.utility .mast-width, .mast, .mast-links, .subnav, .subnav nav, .promises, .gallery-meta, .custom, .bar-inner, .purchase, .delivery, .count > div { display: flex; align-items: center; }
.utility .mast-width { height: 40px; justify-content: space-between; }
.utility .mast-width div { display: flex; gap: 24px; }
.mast { height: 60px; gap: 40px; }
.mast > img { width: 180px; height: 38px; object-fit: contain; }
.mast-links { gap: clamp(14px, 2.4vw, 46px); white-space: nowrap; font-size: 16px; font-weight: 500; }
.mast-links span { position: relative; }
.mast-links sup { position: absolute; top: -7px; right: -24px; border-radius: 4px; color: white; background: var(--color-danger); padding: 0 4px; font-size: 12px; }
.mast form { position: relative; display: flex; flex: 0 1 420px; min-width: 130px; height: 36px; margin-left: auto; background: var(--color-bg-muted); }
.search-icon { position: relative; flex: 0 0 14px; height: 14px; margin: auto 16px auto 20px; border: 1.5px solid var(--color-text-tertiary); border-radius: 50%; }
.search-icon::after { content: ''; position: absolute; width: 7px; height: 1.5px; background: var(--color-text-tertiary); bottom: -2px; right: -5px; transform: rotate(45deg); }
.mast input { min-width: 0; width: 100%; border: 0; background: transparent; }
.mast input::placeholder { color: var(--color-text-disabled); }
.mast form button { flex: 0 0 70px; color: white; background: var(--shop-blue); }
.mast small { position: absolute; right: 21px; top: -16px; padding: 4px 12px; color: white; background: var(--shop-search-badge); border-radius: 4px; font-size: 12px; pointer-events: none; }
.subnav { height: 42px; justify-content: space-between; gap: 24px; }
.subnav h1 { font-size: 12px; font-weight: 400; color: var(--color-text-secondary); margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.subnav nav { height: 100%; width: 50%; justify-content: space-around; flex-shrink: 0; }
.subnav button { position: relative; height: 100%; letter-spacing: 1px; }
.subnav button.active::after { content: ''; position: absolute; bottom: 0; height: 2px; width: 18px; left: calc(50% - 9px); background: var(--color-text); }
.product-layout { display: grid; grid-template-columns: 43.34% calc(50% + 2px); justify-content: space-between; gap: 0; padding-bottom: 32px; }
.gallery { min-width: 0; }
.photo { display: grid; place-items: center; height: 540px; }
.photo > img { width: min(384px, 90%); height: auto; max-height: 380px; object-fit: contain; }
.dots { display: flex; justify-content: center; margin-top: 48px; }
.dots button { width: 20px; height: 22px; display: grid; place-items: center; }
.dots i { width: 10px; height: 10px; border-radius: 50%; background: var(--color-border-strong); }
.dots [aria-pressed=true] i { background: var(--shop-blue); }
.gallery-meta { margin-top: 20px; gap: 12px; font-size: 12px; color: var(--color-text-secondary); }
.gallery-meta > span { margin-right: auto; color: var(--color-text-tertiary); }
.gallery-meta img { width: 121px; }
.choices { min-width: 0; padding-right: 4px; }
.promises { min-height: 50px; gap: 20px; color: var(--color-text-secondary); font-size: 12px; }
.promises button, .link, .delivery span, .pricing > span { color: var(--shop-blue); }
.choice-group { margin-top: 32px; }
.promises + .choice-group { margin-top: 20px; }
.choice-group h2 { font-size: 14px; line-height: 20px; font-weight: 400; margin: 0 0 16px; }
.choice-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.option { position: relative; min-width: 0; min-height: 46px; padding: 8px 12px; display: grid; place-content: center; text-align: center; font-size: 12px; border: 1px solid var(--shop-rule); border-radius: 4px; }
.option.selected, .custom { border-color: var(--shop-blue); }
.option.muted { color: var(--color-text-disabled); }
.option span { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); color: var(--color-text-disabled); font-size: 12px; }
.custom { height: 68px; padding: 0 16px; gap: 24px; background: var(--color-primary-subtle); border: 1px solid var(--shop-blue); border-radius: 4px; }
.custom > img { width: 43px; height: 44px; }
.custom-info { text-align: left; flex: 1; }
.custom-info b, .custom-info span, .delivery small { display: block; }
.custom-info span { margin-top: 4px; font-size: 12px; color: var(--color-text-secondary); }
.sales-store .blue { color: white; border-radius: 4px; background: var(--shop-blue); font-size: 13px; height: 32px; }
.sales-store .blue:hover { background: var(--color-primary-hover); }
.sales-store .blue:disabled { background: var(--color-text-disabled); }
.modify { flex: 0 0 80px; }
.additional { padding: 24px 0; border-top: 1px solid var(--color-border-subtle); scroll-margin-top: 145px; }
.additional h2 { font-size: 18px; margin: 0 0 16px; }
.additional dl { display: grid; grid-template-columns: 140px 1fr; line-height: 2.2; margin: 0; }
.additional dd { margin: 0; }
.tools { position: fixed; z-index: 3; top: 47.4%; transform: translateY(-50%); left: min(calc(50% + 652px), calc(100% - 74px)); width: 70px; background: white; box-shadow: var(--shop-tools-shadow); }
.tools button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 100%; height: 70px; color: var(--color-text-secondary); font-size: 12px; }
.tools img { width: 32px; height: 30px; }
.tools button:last-child { background: var(--color-bg-subtle); }
.tools i { width: 15px; height: 15px; border: solid var(--color-text-secondary); border-width: 2px 2px 0 0; transform: translateY(4px) rotate(-45deg); }
.buy-bar { position: fixed; bottom: 0; left: 0; right: 0; z-index: 5; height: 90px; background: white; border-top: 1px solid var(--color-border); box-shadow: var(--shop-buybar-shadow); }
.bar-inner { height: 100%; align-items: flex-start; justify-content: space-between; padding-top: 16px; }
.delivery { gap: 8px; align-items: flex-start; padding-top: 4px; font-size: 12px; }
.delivery img { width: 20px; }
.delivery small { margin-top: 4px; font-size: 12px; color: var(--color-text-secondary); }
.purchase { width: calc(50% + 2px); padding-right: 4px; gap: 20px; }
.count { align-self: flex-start; margin-right: auto; margin-top: 4px; }
.count > div { height: 38px; border: 1px solid var(--shop-rule); border-radius: 4px; overflow: hidden; }
.count input { width: 39px; min-width: 0; height: 100%; border: solid var(--shop-rule); border-width: 0 1px; text-align: center; border-radius: 0; }
.count div button { width: 36px; height: 100%; }
.count .link { display: block; margin-top: 8px; color: var(--shop-blue); font-size: 12px; }
.pricing { font-size: 12px; }
.pricing > span { font-size: 14px; }
.pricing strong { font: bold clamp(18px,1.4vw,28px)/1.1 Arial,sans-serif; }
.buy { flex: 0 0 96px; }
.detail-intro { margin: 0 0 16px; color: var(--color-text-secondary); }
.detail-summary { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.detail-summary h3 { margin: 0; font-size: 14px; }
.detail-summary span { color: var(--shop-blue); font-size: 12px; }
.detail-options { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
.sales-store .detail-options button { padding: 8px 12px; border: 1px solid var(--shop-rule); border-radius: 4px; }
.sales-store .detail-options button[aria-pressed=true] { border-color: var(--shop-blue); color: var(--shop-blue); background: var(--color-primary-subtle); }
.edit-message { margin: 12px 0 0; color: var(--color-text-secondary); }
.toast { position: fixed; z-index: 6; top: 50%; left: 50%; transform: translate(-50%,-50%); margin: 0; background: var(--shop-toast-surface); border-radius: 4px; padding: 12px 12px; color: white; font-size: 14px; line-height: 14px; pointer-events: none; }
@media (max-width: 1400px) {
  .tools { display: none; }
  .mast-links { gap: 24px; font-size: 14px; }
}
@media (max-width: 960px) {
  .mast-links { display: none; }
  .product-layout { grid-template-columns: 40% 57%; }
  .gallery-meta { flex-wrap: wrap; }
  .gallery-meta img { width: 90px; }
  .purchase { width: 57%; }
  .promises { flex-wrap: wrap; gap: 8px; }
}
@media (max-width: 700px) {
  .page-width, .mast-width { width: calc(100% - 32px); }
  .utility { display: none; }
  .mast { height: 52px; gap: 16px; }
  .mast > img { width: 115px; height: auto; }
  .mast small, .mast form > span { display: none; }
  .mast form { height: 32px; }
  .mast input { padding: 0 8px; }
  .mast form button { flex-basis: 44px; }
  .subnav { height: auto; flex-wrap: wrap; gap: 0; }
  .subnav nav { height: 36px; width: 100%; justify-content: space-between; }
  .product-layout { display: block; }
  .photo { height: 230px; }
  .photo > img { max-height: 200px; }
  .dots { margin-top: 0; }
  .gallery-meta { margin: 8px 0 16px; }
  .choices { padding-right: 0; }
  .choice-group { margin-top: 20px; }
  .custom { gap: 12px; }
  .bar-inner { padding-top: 8px; }
  .delivery { display: none; }
  .purchase { width: 100%; gap: 8px; }
  .count div button { width: 26px; }
  .count input { width: 32px; }
  .buy { flex-basis: 74px; }
  .pricing > span { font-size: 12px; }
  .buy-bar { height: calc(76px + env(safe-area-inset-bottom)); }
  .additional { scroll-margin-top: 110px; }
}
</style>
