<script setup lang="ts">
import { computed, onActivated, ref, shallowRef } from 'vue'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import FormControl from '@/views/ai-product/primitives/FormControl.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import StatusTag from '@/components/content/StatusTag.vue'
import { downloadTextFile } from '@/utils/download'
import TaskDialog from '../components/TaskDialog.vue'
import CatalogFilters, { type CatalogField } from './CatalogFilters.vue'
import CatalogTable from './CatalogTable.vue'
import CustomProductEditor from './CustomProductEditor.vue'
import { amountPattern, fa, malls, panels, sourceProducts, type CustomProduct } from './catalogData'
import { changeCatalog, readCatalog } from './catalogStorage'

const filterFields: CatalogField[] = [
  { key: 'code', label: '商品编码' }, { key: 'material', label: '物料编码' },
  { key: 'name', label: '商品名称' }, { key: 'mall', label: '商城', options: malls },
  { key: 'status', label: '状态', options: ['新建', '启用', '停用'] }, { key: 'fa', label: 'FA', options: [fa] },
  { key: 'panel', label: '面板类别', options: panels }, { key: 'id', label: '定制商品编码' }
]
const columns = [
  { key: 'select', label: '选择' }, { key: 'id', label: '定制商品编码' },
  ...filterFields.slice(0, 3), { key: 'print', label: '喷绘类型' }, ...filterFields.slice(3, 5),
  { key: 'tabText', label: '首页价格 Tab' }, { key: 'price', label: '原价（元）' },
  { key: 'activityPrice', label: '活动价（元）' }, filterFields[6], filterFields[5],
  { key: 'category', label: '品类' }, { key: 'kind', label: '定制类型' }, { key: 'created', label: '创建时间' }
]
const form = ref<Record<string, string>>({})
const applied = ref<Record<string, string>>({})
const records = shallowRef<CustomProduct[]>([])
const selected = ref<string[]>([])
const loading = ref(true)
const busy = ref(false)
const loadError = ref(false)
const error = ref('')
const message = ref('')
const editor = ref<'create' | 'edit' | 'detail'>()
const editing = shallowRef<CustomProduct>()
const dialog = ref<'delete' | 'price'>()
const batchPrice = ref('')
const batchActivityPrice = ref('')
const priceError = ref('')
const rows = computed(() => records.value.filter(row => filterFields.every(field => {
  const term = applied.value[field.key]?.trim()
  if (!term) return true
  const value = field.key === 'fa' ? fa : String(row[field.key as keyof CustomProduct] || '')
  return field.options ? value === term : value.toLowerCase().includes(term.toLowerCase())
})))
const selectedRows = computed(() => rows.value.filter(row => selected.value.includes(row.id)))
const allSelected = computed(() => rows.value.length > 0 && rows.value.every(row => selected.value.includes(row.id)))

async function load() {
  loadError.value = false
  try {
    records.value = (await readCatalog('products')).map(row => ({
      ...row, category: sourceProducts.find(item => item.code === row.code)?.category || row.category
    })).sort((a, b) => b.created.localeCompare(a.created) || b.id.localeCompare(a.id))
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}
onActivated(load)

function query() {
  applied.value = { ...form.value }
  selected.value = []
}

function reset() {
  form.value = {}
  query()
}

function toggleAll(event: Event) {
  selected.value = (event.target as HTMLInputElement).checked ? rows.value.map(row => row.id) : []
}

function openEditor(mode: typeof editor.value, row?: CustomProduct) {
  editing.value = row
  editor.value = mode
  error.value = ''
}

async function update(changes: CustomProduct[], success: string, removed: string[] = []) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await changeCatalog('products', changes, removed)
    await load()
    selected.value = []
    editor.value = undefined
    dialog.value = undefined
    message.value = success
  } catch {
    error.value = '保存失败，请重试。'
  } finally {
    busy.value = false
  }
}

function changeStatus(status: '启用' | '停用') {
  const changes = selectedRows.value.filter(row => row.status !== status).map(row => ({ ...row, status }))
  void update(changes, `已${status} ${changes.length} 件定制商品。`)
}

function openPrice() {
  batchPrice.value = ''
  batchActivityPrice.value = ''
  priceError.value = ''
  error.value = ''
  dialog.value = 'price'
}

function savePrices() {
  const price = batchPrice.value.trim()
  const activityPrice = batchActivityPrice.value.trim()
  if ((!price && !activityPrice) || [price, activityPrice].some(value => value && !amountPattern.test(value))) {
    priceError.value = '至少填写一项有效金额，最多保留两位小数。'
    return
  }
  const changes = selectedRows.value.map(row => ({ ...row, price: price || row.price, activityPrice: activityPrice || row.activityPrice }))
  void update(changes, `已更新 ${changes.length} 件定制商品的价格。`)
}

function exportRows() {
  const csvColumns = columns.slice(1)
  const quote = (value: unknown) => {
    const text = String(value ?? '')
    return '"' + (/^[=+@\-\t\r]/.test(text) ? "'" : '') + text.replace(/"/g, '""') + '"'
  }
  const lines = [csvColumns.map(column => quote(column.label)).join(',')]
  for (const row of rows.value) {
    lines.push(csvColumns.map(column => quote(column.key === 'fa' ? fa : row[column.key as keyof CustomProduct])).join(','))
  }
  downloadTextFile({ content: '\uFEFF' + lines.join('\r\n'), mimeType: 'text/csv;charset=utf-8', fileName: '定制商品.csv' })
}
</script>

<template>
  <CustomProductEditor v-if="editor" :record="editing" :readonly="editor === 'detail'" :saving="busy" :save-error="error" @close="openEditor(undefined)" @save="row => update([row], '已保存定制商品。')" />
  <div v-else class="private-catalog-page">
    <ContentPageHeader title="定制商品管理" description="查询定制商品，维护价格、业务组与启停状态。" />
    <CatalogFilters v-model="form" :fields="filterFields" v-model:applied="applied" @query="query" @reset="reset" @remove="selected = []" />
    <ListSurface>
      <template #toolbar>
        <div class="catalog-toolbar">
          <span>共 {{ rows.length }} 条<span v-if="selected.length">，已选 {{ selected.length }} 条</span></span>
          <div class="catalog-actions">
            <ActionButton disabled title="产品原型暂未定义此操作">批量新建</ActionButton>
            <ActionButton disabled title="产品原型暂未定义此操作">一键更新</ActionButton>
            <ActionButton :disabled="busy || !rows.length" @click="exportRows">批量导出</ActionButton>
            <ActionButton :disabled="busy || selectedRows.length !== 1" @click="openEditor('detail', selectedRows[0])">详情</ActionButton>
            <ActionButton :disabled="busy || selectedRows.length !== 1" @click="openEditor('edit', selectedRows[0])">修改</ActionButton>
            <ActionButton :disabled="busy || !selectedRows.some(row => row.status !== '启用')" @click="changeStatus('启用')">启用</ActionButton>
            <ActionButton :disabled="busy || !selectedRows.some(row => row.status !== '停用')" @click="changeStatus('停用')">停用</ActionButton>
            <ActionButton :disabled="busy || !selectedRows.length" @click="openPrice">批量修改价格</ActionButton>
            <ActionButton variant="danger" :disabled="busy || !selectedRows.length" @click="dialog = 'delete'">删除</ActionButton>
            <ActionButton variant="primary" :disabled="busy || loadError" @click="openEditor('create')">新建</ActionButton>
          </div>
        </div>
      </template>
      <CatalogTable :columns="columns" :rows="loading || loadError ? [] : rows" label="定制商品列表">
        <template #header-select><input type="checkbox" aria-label="全选筛选结果" :disabled="loading || loadError || !rows.length" :checked="allSelected && !loadError" @change="toggleAll" /></template>
        <template #cell-select="{ row }"><input v-model="selected" type="checkbox" :value="row.id" :aria-label="`选择定制商品 ${row.id}`" /></template>
        <template #cell-id="{ row }"><button type="button" class="catalog-link" @click="openEditor('detail', row)">{{ row.id }}</button></template>
        <template #cell-status="{ row }"><StatusTag :tone="row.status === '启用' ? 'success' : row.status === '停用' ? 'neutral' : 'info'">{{ row.status }}</StatusTag></template>
        <template #cell-fa>{{ fa }}</template>
      </CatalogTable>
      <FeedbackState
        v-if="loading || loadError || !rows.length"
        :state="loading ? 'loading' : loadError ? 'error' : records.length ? 'filtered-empty' : 'empty'"
        :title="loading ? '正在读取定制商品' : loadError ? '无法读取定制商品' : records.length ? '没有符合条件的定制商品' : '暂无定制商品'"
      >
        <template v-if="loadError" #action><button type="button" class="btn btn-secondary" @click="load">重试</button></template>
      </FeedbackState>
    </ListSurface>
    <p v-if="message" class="catalog-notice" role="status">{{ message }}</p>
    <p v-if="error && !dialog" class="catalog-error" role="alert">{{ error }}</p>

    <TaskDialog :open="!!dialog" :title="dialog === 'price' ? '批量修改价格' : '删除定制商品'" @close="dialog = undefined">
      <div v-if="dialog === 'price'" class="catalog-form">
        <p class="catalog-caption">已选 {{ selectedRows.length }} 件商品。留空的价格项保留原值。</p>
        <FormControl v-model="batchPrice" label="原价（元）" inputmode="decimal" />
        <FormControl v-model="batchActivityPrice" label="活动价（元）" inputmode="decimal" />
        <p v-if="priceError" class="catalog-error" role="alert">{{ priceError }}</p>
      </div>
      <p v-else class="catalog-caption">确认删除所选的 {{ selectedRows.length }} 件定制商品？</p>
      <p v-if="error" class="catalog-error" role="alert">{{ error }}</p>
      <template #footer>
        <ActionButton :disabled="busy" @click="dialog = undefined">取消</ActionButton>
        <ActionButton v-if="dialog === 'price'" variant="primary" :loading="busy" @click="savePrices">保存</ActionButton>
        <ActionButton v-else variant="danger" :loading="busy" @click="update([], '已删除所选定制商品。', selectedRows.map(row => row.id))">确认删除</ActionButton>
      </template>
    </TaskDialog>
  </div>
</template>

<style scoped src="./catalogPage.css"></style>
<style scoped>
.catalog-caption { margin: 0; color: var(--color-text-secondary); font-size: 13px; }
</style>
