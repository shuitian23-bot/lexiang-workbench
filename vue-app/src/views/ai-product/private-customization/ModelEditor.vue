<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import ActionButton from '@/views/ai-product/primitives/ActionButton.vue'
import FormControl from '@/views/ai-product/primitives/FormControl.vue'
import SectionCard from '@/views/ai-product/primitives/SectionCard.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import TaskDialog from '../components/TaskDialog.vue'
import { modelFiles, newCatalogCode, productTypes, type ModelRecord } from './catalogData'

const props = defineProps<{ record?: ModelRecord; saving: boolean; saveError?: string }>()
const emit = defineEmits<{ close: []; save: [row: ModelRecord] }>()
const type = ref(props.record?.type || '')
const name = ref(props.record?.name || '')
const description = ref(props.record?.description || '')
const sort = ref(props.record?.sort || '')
const files = shallowRef({ ...props.record?.images })
const urls = shallowRef<Record<string, string>>({})
const fileErrors = ref<Record<string, string>>({})
const attempted = ref(false)
const form = ref<HTMLElement | null>(null)
const types = [{ label: '请选择', value: '' }, ...productTypes.slice(0, 2).map(value => ({ label: value, value }))]
const notebook = computed(() => type.value === productTypes[0])
const groups = computed(() => notebook.value ? ['基础资料', 'A 面喷绘模板', 'C 面模板', '开机画面']
  : type.value === productTypes[1] ? ['平板背面模型', '开机画面'] : [])
const validSort = computed(() => /^\d+$/.test(sort.value.trim()) && Number.isSafeInteger(Number(sort.value)))
const sortError = computed(() => attempted.value && (notebook.value || sort.value !== '') && !validSort.value ? '请输入非负整数排序。' : '')

watch(files, (next, _, cleanup) => {
  const previews = Object.fromEntries(Object.entries(next).map(([key, file]) => [key, URL.createObjectURL(file)]))
  urls.value = previews
  cleanup(() => Object.values(previews).forEach(url => URL.revokeObjectURL(url)))
}, { immediate: true })

const requests: Record<string, symbol> = {}
const pending = ref<string[]>([])

onBeforeUnmount(() => Object.keys(requests).forEach(key => delete requests[key]))

async function selectFile(field: typeof modelFiles[number], event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const request = Symbol(field.key)
  requests[field.key] = request
  if (!pending.value.includes(field.key)) pending.value.push(field.key)
  try {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      fileErrors.value[field.key] = '请上传 JPG、PNG 或 WebP 图片。'
      return
    }
    if (file.size >= field.limit * 1024 * 1024) {
      fileErrors.value[field.key] = `图片须小于 ${field.limit} MB。`
      return
    }
    const image = await createImageBitmap(file).catch(() => null)
    if (!image) {
      if (requests[field.key] === request) fileErrors.value[field.key] = '无法读取这张图片，请更换为 JPG、PNG 或 WebP。'
      return
    }
    image.close()
    if (requests[field.key] !== request) return
    files.value = { ...files.value, [field.key]: file }
    delete fileErrors.value[field.key]
  } finally {
    if (requests[field.key] === request) pending.value = pending.value.filter(key => key !== field.key)
  }
}

function removeFile(key: string) {
  delete requests[key]
  pending.value = pending.value.filter(item => item !== key)
  const remaining = { ...files.value }
  delete remaining[key]
  files.value = remaining
  delete fileErrors.value[key]
}

function fileError(field: typeof modelFiles[number]) {
  return fileErrors.value[field.key] || (attempted.value && field.required && !files.value[field.key] ? '请上传' + field.label + '。' : '')
}

async function save() {
  if (props.saving || pending.value.length) return
  attempted.value = true
  const accepted = modelFiles.filter(item => groups.value.includes(item.group))
  const required = accepted.find(item => item.required && !files.value[item.key])
  const invalid = !groups.value.length ? 'model-type' : !name.value.trim() ? 'model-name'
    : notebook.value && !description.value.trim() ? 'model-description' : sortError.value ? 'model-sort'
    : required ? 'model-file-' + required.key : ''
  if (invalid) {
    await nextTick()
    form.value?.querySelector<HTMLElement>('#' + invalid)?.focus()
    return
  }
  const images = Object.fromEntries(accepted.filter(item => files.value[item.key]).map(item => [item.key, files.value[item.key]]))
  emit('save', {
    id: props.record?.id || newCatalogCode('MX'), type: type.value, name: name.value.trim(),
    description: description.value.trim(), sort: sort.value.trim() || '1', images
  })
}
</script>

<template>
  <TaskDialog :open="true" :title="record ? '修改机型' : '新建机型'" wide @close="emit('close')">
    <div ref="form" class="model-editor catalog-form">
      <SectionCard size="compact">
        <template #header><SectionHeader title="机型信息" /></template>
        <div class="catalog-fields">
          <FormControl id="model-type" v-model="type" label="产品类型" kind="select" :options="types" required :error="attempted && !groups.length ? '请选择产品类型。' : ''" />
          <FormControl id="model-name" v-model="name" label="型号" placeholder="例如拯救者 Y9000P 2024" required :error="attempted && !name.trim() ? '请填写型号。' : ''" />
          <FormControl v-if="groups.length" id="model-description" v-model="description" label="描述" :required="notebook" :error="attempted && notebook && !description.trim() ? '请填写描述。' : ''" />
          <FormControl v-if="groups.length" id="model-sort" v-model="sort" label="排序" kind="number" min="0" step="1" :required="notebook" :error="sortError" />
        </div>
      </SectionCard>
      <SectionCard v-for="group in groups" :key="group" size="compact">
        <template #header><SectionHeader :title="group" /></template>
        <div class="catalog-fields">
          <div v-for="field in modelFiles.filter(item => item.group === group)" :key="field.key" class="model-upload">
            <label class="upload-title" :for="'model-file-' + field.key">{{ field.label }}<span v-if="field.required">（必填）</span></label>
            <div class="upload-row">
              <label class="upload-trigger">
                <input
                  :id="'model-file-' + field.key" type="file" accept="image/jpeg,image/png,image/webp"
                  :aria-label="field.label" :aria-invalid="!!fileError(field)" :aria-describedby="'model-file-note-' + field.key"
                  @change="selectFile(field, $event)"
                />
                {{ files[field.key] ? '更换图片' : '上传图片' }}
              </label>
              <ActionButton v-if="files[field.key]" size="sm" variant="ghost" @click="removeFile(field.key)">移除</ActionButton>
            </div>
            <div v-if="files[field.key]" class="model-image">
              <img :src="urls[field.key]" alt="" /><span>{{ files[field.key].name }}</span>
            </div>
            <p :id="'model-file-note-' + field.key" class="form-note" :class="{ 'catalog-error': fileError(field) }" aria-live="polite">
              {{ pending.includes(field.key) ? '正在校验图片…' : fileError(field) || `${field.helper}支持 JPG、PNG、WebP，小于 ${field.limit} MB。` }}
            </p>
          </div>
        </div>
      </SectionCard>
      <p v-if="saveError" class="catalog-error" role="alert">{{ saveError }}</p>
    </div>
    <template #footer>
      <ActionButton :disabled="saving" @click="emit('close')">取消</ActionButton>
      <ActionButton variant="primary" :loading="saving" :disabled="pending.length > 0" @click="save">保存</ActionButton>
    </template>
  </TaskDialog>
</template>

<style scoped src="./catalogPage.css"></style>
<style scoped>
.model-editor { container-type: inline-size; }
.model-upload { display: grid; align-content: start; gap: 8px; min-width: 0; }
.upload-title { font-size: 13px; font-weight: 500; }
.upload-title span, .form-note { color: var(--color-text-secondary); font-size: 12px; font-weight: 400; }
.form-note { margin: 0; }
.form-note.catalog-error { color: var(--color-danger); }
.upload-row, .model-image { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; overflow-wrap: anywhere; }
.model-image img { width: 40px; height: 32px; border-radius: var(--radius-md); object-fit: contain; background: var(--color-bg-subtle); }
.upload-trigger { position: relative; display: inline-flex; align-items: center; height: 36px; padding-inline: 16px; border: 1px solid var(--color-border); border-radius: var(--radius-md); color: var(--color-text); font-size: 13px; cursor: pointer; }
.upload-trigger input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.upload-trigger:focus-within { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.upload-trigger:has([aria-invalid="true"]) { border-color: var(--color-danger); }
</style>
