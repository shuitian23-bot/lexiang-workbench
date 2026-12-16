<script setup lang="ts">
import { computed, onActivated, ref, shallowRef } from 'vue'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import ContentPageHeader from '@/components/content/ContentPageHeader.vue'
import ListSurface from '@/components/content/ListSurface.vue'
import FeedbackState from '@/components/content/FeedbackState.vue'
import TaskDialog from '../components/TaskDialog.vue'
import CatalogFilters from './CatalogFilters.vue'
import CatalogTable from './CatalogTable.vue'
import ModelEditor from './ModelEditor.vue'
import { productTypes, type ModelRecord } from './catalogData'
import { changeCatalog, readCatalog } from './catalogStorage'

const filterFields = [{ key: 'name', label: '机型' }, { key: 'type', label: '产品类型', options: productTypes }]
const columns = [
  { key: 'select', label: '选择' }, { key: 'sort', label: '排序' }, { key: 'type', label: '产品类型' },
  { key: 'name', label: '机型' }, { key: 'id', label: '机型编码' }, { key: 'description', label: '描述' },
  { key: 'a', label: 'A 面底图／机箱顶部／摄像头边栏' }, { key: 'c', label: 'C 面底图／机箱底部' },
  { key: 'boot', label: '开机底图／屏幕图' }, { key: 'other', label: '其他／机箱左侧' }, { key: 'right', label: '机箱右侧' }, { key: 'action', label: '操作' }
]
const filters = ref<Record<string, string>>({})
const applied = ref<Record<string, string>>({})
const selected = ref('')
const records = shallowRef<ModelRecord[]>([])
const loading = ref(true)
const loadError = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const editor = ref(false)
const editing = shallowRef<ModelRecord>()
const removing = shallowRef<ModelRecord>()
const rows = computed(() => records.value.filter(row =>
  row.name.toLowerCase().includes(applied.value.name?.trim().toLowerCase() || '') &&
  (!applied.value.type || applied.value.type === row.type)))
const selectedRow = computed(() => rows.value.find(row => row.id === selected.value))

async function load() {
  loadError.value = false
  try {
    records.value = (await readCatalog('models')).sort((a, b) => Number(a.sort) - Number(b.sort) || a.name.localeCompare(b.name))
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}
onActivated(load)

function query() {
  applied.value = { ...filters.value }
  selected.value = ''
}

function reset() {
  filters.value = {}
  query()
}

function openEditor(row?: ModelRecord) {
  error.value = ''
  editing.value = row
  editor.value = true
}

function askRemove(row: ModelRecord) {
  error.value = ''
  removing.value = row
}

async function update(changes: ModelRecord[], message: string, removed: string[] = []) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await changeCatalog('models', changes, removed)
    await load()
    if (changes.length) reset()
    editor.value = false
    removing.value = undefined
    selected.value = ''
    notice.value = message
  } catch {
    error.value = '操作失败，请重试。'
  } finally {
    busy.value = false
  }
}

function filesFor(row: ModelRecord, keys: string[]) {
  return keys.map(key => row.images[key]?.name).filter(Boolean).join('、') || '—'
}
</script>

<template>
  <div class="private-catalog-page">
    <ContentPageHeader title="机型维护" description="维护私人定制使用的机型和图片模板。" />
    <CatalogFilters v-model="filters" :fields="filterFields" v-model:applied="applied" @query="query" @reset="reset" @remove="selected = ''" />
    <ListSurface>
      <template #toolbar>
        <div class="catalog-toolbar">
          <span>共 {{ rows.length }} 条</span>
          <div class="catalog-actions">
            <ActionButton :disabled="!selectedRow || busy" @click="openEditor(selectedRow)">修改</ActionButton>
            <ActionButton variant="primary" :disabled="loadError || busy" @click="openEditor()">新建</ActionButton>
          </div>
        </div>
      </template>
      <CatalogTable :columns="columns" :rows="loading || loadError ? [] : rows" label="机型维护列表">
        <template #cell-select="{ row }"><input v-model="selected" type="radio" name="catalog-model" :value="row.id" :aria-label="`选择 ${row.name}`" /></template>
        <template #cell-name="{ row }"><button type="button" class="catalog-link" @click="openEditor(row)">{{ row.name }}</button></template>
        <template #cell-a="{ row }">{{ filesFor(row, ['a', 'aLogo', 'camera', 'tabletLogo']) }}</template>
        <template #cell-c="{ row }">{{ filesFor(row, ['c']) }}</template>
        <template #cell-boot="{ row }">{{ filesFor(row, ['boot', 'screen']) }}</template>
        <template #cell-other="{ row }">{{ filesFor(row, ['base', 'aOther', 'tabletBase']) }}</template>
        <template #cell-right="{ row }">{{ filesFor(row, ['right']) }}</template>
        <template #cell-action="{ row }"><ActionButton size="sm" variant="danger" :disabled="busy" @click="askRemove(row)">删除</ActionButton></template>
      </CatalogTable>
      <FeedbackState
        v-if="loading || loadError || !rows.length"
        :state="loading ? 'loading' : loadError ? 'error' : records.length ? 'filtered-empty' : 'empty'"
        :title="loading ? '正在读取机型' : loadError ? '无法读取机型' : records.length ? '没有符合条件的机型' : '暂无机型'"
      >
        <template v-if="loadError" #action><button type="button" class="btn btn-secondary" @click="load">重试</button></template>
      </FeedbackState>
    </ListSurface>
    <p v-if="notice" class="catalog-notice" role="status">{{ notice }}</p>

    <ModelEditor v-if="editor" :record="editing" :saving="busy" :save-error="error" @close="editor = false" @save="row => update([row], '已保存机型。')" />
    <TaskDialog :open="!!removing" title="删除机型" @close="removing = undefined">
      <p>确认删除「{{ removing?.name }}」及其本地图片模板？</p>
      <p v-if="error" class="catalog-error" role="alert">{{ error }}</p>
      <template #footer>
        <ActionButton :disabled="busy" @click="removing = undefined">取消</ActionButton>
        <ActionButton variant="danger" :loading="busy" @click="removing && update([], '已删除机型。', [removing.id])">确认删除</ActionButton>
      </template>
    </TaskDialog>
  </div>
</template>

<style scoped src="./catalogPage.css"></style>
