<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import FormControl from '@/views/ai-product/primitives/FormControl.vue'
import SectionCard from '@/views/ai-product/primitives/SectionCard.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import TaskDialog from '../components/TaskDialog.vue'
import CatalogFilters from './CatalogFilters.vue'
import CatalogTable from './CatalogTable.vue'
import { amountPattern, businessGroups, customTypes, malls, newCatalogCode, panels, sourceProducts, type CustomProduct, type SourceProduct } from './catalogData'

const props = defineProps<{ record?: CustomProduct; readonly?: boolean; saving: boolean; saveError?: string }>()
const emit = defineEmits<{ close: []; save: [row: CustomProduct] }>()
const controls = ref<HTMLElement | null>(null)
const product = ref<SourceProduct | undefined>(props.record)
const panel = ref(props.record?.panel || '')
const kind = ref(props.record?.kind || '')
const tabText = ref(props.record?.tabText || '')
const price = ref(props.record?.price || '')
const activityPrice = ref(props.record?.activityPrice || '')
const groups = ref([...props.record?.groups || []])
const groupQuery = ref('')
const selectedGroups = computed(() => businessGroups.filter(group => group.toLowerCase().includes(groupQuery.value.trim().toLowerCase())))
const invalid = ref(false)
const picker = ref(false)
const pick = ref('')
const pickerState = ref<Record<string, string>>({ mall: malls[0] })
const applied = ref({ ...pickerState.value })
const pickerFields = [
  { key: 'code', label: '商品编码' }, { key: 'material', label: '物料编码' },
  { key: 'name', label: '商品名称' }, { key: 'mall', label: '商城', options: malls }
]
const pickerColumns = [{ key: 'choose', label: '选择' }, ...pickerFields.filter(field => field.key !== 'material'), pickerFields[1], { key: 'fa', label: 'FA' }, { key: 'group', label: '产品组' }]
const pickerRows = computed(() => sourceProducts.filter(item => pickerFields.every(field => {
  const value = item[field.key as keyof SourceProduct] || ''
  const term = applied.value[field.key]?.trim()
  if (!term) return true
  return field.options ? value === term : value.toLowerCase().includes(term.toLowerCase())
})).map(item => ({ ...item, id: item.code })))
const title = computed(() => props.readonly ? '定制商品详情' : props.record ? '修改定制商品' : '新增定制商品')
const asOptions = (items: string[]) => [{ label: '请选择', value: '' }, ...items.map(value => ({ label: value, value }))]
const priceError = (value: string) => invalid.value && !amountPattern.test(value.trim()) ? '请输入非负金额，最多保留两位小数。' : ''

function changePanel(value: string) {
  panel.value = value
  kind.value = customTypes[panels.indexOf(value)] || ''
}

function queryPicker() {
  applied.value = { ...pickerState.value }
  pick.value = ''
}

function resetPicker() {
  pickerState.value = { mall: malls[0] }
  queryPicker()
}

function openPicker() {
  if (product.value) pickerState.value.mall = product.value.mall
  queryPicker()
  picker.value = true
}

function chooseProduct() {
  const row = pickerRows.value.find(item => item.code === pick.value)
  if (!row) return
  product.value = { code: row.code, material: row.material, name: row.name, mall: row.mall, print: row.print, fa: row.fa, group: row.group }
  picker.value = false
}

async function save() {
  invalid.value = true
  const base = product.value
  const field = !base ? 'catalog-pick' : !panel.value ? 'catalog-panel' : !kind.value ? 'catalog-kind'
    : Array.from(tabText.value).length > 18 ? 'catalog-tab-text' : priceError(price.value) ? 'catalog-price'
    : priceError(activityPrice.value) ? 'catalog-activity-price' : !groups.value.length ? 'catalog-group-search' : ''
  if (!base || field) {
    await nextTick()
    controls.value?.querySelector<HTMLElement>('#' + field)?.focus()
    return
  }
  const category = sourceProducts.find(item => item.code === base.code)?.category ||
    (props.record?.code === base.code ? props.record.category : '')
  emit('save', {
    ...base, id: props.record?.id || newCatalogCode('DZ'), status: props.record?.status || '新建',
    panel: panel.value, kind: kind.value, category, tabText: tabText.value.trim(), price: price.value.trim(),
    activityPrice: activityPrice.value.trim(), groups: [...groups.value], created: props.record?.created || new Date().toISOString().slice(0, 10)
  })
}
</script>

<template>
  <div ref="controls" class="private-catalog-page">
    <ContentPageHeader :title="title">
      <template #actions><ActionButton @click="emit('close')">返回列表</ActionButton></template>
    </ContentPageHeader>
    <div class="catalog-form">
      <SectionCard>
        <template #header><SectionHeader title="商品信息" /></template>
        <div class="catalog-fields">
          <div class="catalog-field-full catalog-picker-trigger">
            <FormControl label="商品编码" :model-value="product?.code || ''" readonly :error="invalid && !product ? '请选择商品。' : ''" />
            <ActionButton v-if="!readonly" id="catalog-pick" @click="openPicker">{{ product ? '更换商品' : '选择商品' }}</ActionButton>
          </div>
          <FormControl label="物料编码" :model-value="product?.material || ''" readonly />
          <FormControl label="商品名称" :model-value="product?.name || ''" readonly />
          <FormControl label="商城" :model-value="product?.mall || ''" readonly />
          <FormControl label="喷绘类型" :model-value="product?.print || ''" readonly />
        </div>
      </SectionCard>
      <SectionCard>
        <template #header><SectionHeader title="定制与价格" /></template>
        <div class="catalog-fields">
          <FormControl id="catalog-panel" :model-value="panel" label="面板类别" kind="select" :options="asOptions(panels)" :disabled="readonly" required :error="invalid && !panel ? '请选择面板类别。' : ''" @update:model-value="changePanel" />
          <FormControl id="catalog-kind" v-model="kind" label="定制类型" kind="select" :options="asOptions([...new Set([...customTypes, kind].filter(Boolean))])" :disabled="readonly" required :error="invalid && !kind ? '请选择定制类型。' : ''" />
          <FormControl id="catalog-tab-text" class="catalog-field-full" v-model="tabText" label="首页价格 Tab" helper="最多 18 个字符。" :readonly="readonly" :error="invalid && Array.from(tabText).length > 18 ? '首页价格 Tab 最多 18 个字符。' : ''" />
          <FormControl id="catalog-price" v-model="price" label="原价（元）" inputmode="decimal" required :readonly="readonly" :error="priceError(price)" />
          <FormControl id="catalog-activity-price" v-model="activityPrice" label="活动价（元）" inputmode="decimal" required :readonly="readonly" :error="priceError(activityPrice)" />
        </div>
      </SectionCard>
      <SectionCard>
        <template #header><SectionHeader title="业务组" /></template>
        <p v-if="readonly" class="group-total">{{ groups.join('、') || '—' }}</p>
        <template v-else>
          <div class="groups-heading">
            <FormControl id="catalog-group-search" v-model="groupQuery" label="搜索业务组" kind="search" placeholder="输入业务组名称" />
            <p class="group-total">已选 {{ groups.length }} 个</p>
          </div>
          <fieldset class="groups-grid">
            <legend>适用业务组（必填）</legend>
            <label v-for="group in selectedGroups" :key="group"><input v-model="groups" type="checkbox" :value="group" />{{ group }}</label>
            <p v-if="!selectedGroups.length" class="group-total">没有匹配的业务组。</p>
          </fieldset>
          <p v-if="invalid && !groups.length" class="catalog-error" role="alert">请至少选择一个业务组。</p>
        </template>
        <template v-if="!readonly" #footer>
          <p v-if="saveError" class="catalog-error" role="alert">{{ saveError }}</p>
          <div class="catalog-actions">
            <ActionButton @click="emit('close')">取消</ActionButton>
            <ActionButton variant="primary" :loading="saving" @click="save">保存</ActionButton>
          </div>
        </template>
      </SectionCard>
    </div>
    <TaskDialog v-if="!readonly" :open="picker" title="选择商品" wide @close="picker = false">
      <div class="picker-content">
        <CatalogFilters v-model="pickerState" :fields="pickerFields" v-model:applied="applied" :defaults="{ mall: malls[0] }" @query="queryPicker" @reset="resetPicker" @remove="pick = ''" />
        <CatalogTable :columns="pickerColumns" :rows="pickerRows" label="可选商品">
          <template #cell-choose="{ row }"><input v-model="pick" type="radio" name="catalog-product" :value="row.code" :aria-label="`选择 ${row.code}`" /></template>
        </CatalogTable>
        <p v-if="!pickerRows.length" class="catalog-state" role="status">暂无符合条件的商品。</p>
      </div>
      <template #footer>
        <ActionButton @click="picker = false">取消</ActionButton>
        <ActionButton variant="primary" :disabled="!pick" @click="chooseProduct">确认选择</ActionButton>
      </template>
    </TaskDialog>
  </div>
</template>

<style scoped src="./catalogPage.css"></style>
<style scoped>
.catalog-picker-trigger { align-items: flex-end; }
.catalog-picker-trigger > :first-child { flex: 1 1 220px; }
.groups-heading { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; }
.group-total { margin: 0; color: var(--color-text-secondary); font-size: 13px; }
.groups-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(154px, 1fr)); gap: 8px; min-width: 0; max-height: 220px; overflow: auto; padding: 12px; margin: 12px 0; border: 1px solid var(--color-border-subtle); border-radius: var(--radius-md); }
.groups-grid label { display: flex; gap: 8px; align-items: center; font-size: 13px; }
.groups-grid input { accent-color: var(--color-primary); }
.groups-grid legend { padding-inline: 4px; color: var(--color-text-secondary); font-size: 12px; }
.picker-content { display: grid; gap: 12px; container-type: inline-size; }
</style>
