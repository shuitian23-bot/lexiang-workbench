<script lang="ts">
type Option = string | { label: string; value: string }
export type CatalogField = { key: string; label: string; options?: Option[]; readonlyValue?: string }
</script>

<script setup lang="ts">
import { computed } from 'vue'
import FilterField from '@/components/content/FilterField.vue'
import FilterLayout from '@/components/content/FilterLayout.vue'
import FilterSelect from '@/components/content/FilterSelect.vue'
import { clearFilterFields } from '@/components/content/clearFilterFields'

const props = defineProps<{ fields: CatalogField[]; defaults?: Record<string, string> }>()
const values = defineModel<Record<string, string>>({ required: true })
const applied = defineModel<Record<string, string>>('applied', { required: true })
const emit = defineEmits<{ query: []; reset: []; remove: [] }>()

const resettable = computed(() => props.fields.some(({ key, readonlyValue }) => {
  if (readonlyValue) return false
  const initial = props.defaults?.[key] ?? ''
  return (values.value[key] ?? initial) !== initial || (applied.value[key] ?? initial) !== initial
}))

const slotNames = (key: string) => `field-${key}`
const optionValue = (option: Option) => typeof option === 'string' ? option : option.value
const optionLabel = (option: Option) => typeof option === 'string' ? option : option.label

function setField(key: string, value: string) {
  values.value = { ...values.value, [key]: value }
}

function remove(keys: string[]) {
  const draft = { ...values.value }
  const active = { ...applied.value }
  clearFilterFields(draft, active, props.defaults ?? {}, keys)
  values.value = draft
  applied.value = active
  emit('remove')
}
</script>

<template>
  <FilterLayout
    class="standard-filter-controls"
    aria-label="列表筛选"
    :applied="applied"
    :defaults="defaults"
    @submit.prevent="emit('query')"
    @remove="remove"
  >
    <FilterField
      v-for="field in fields"
      :key="field.key"
      :label="field.label"
      :group="Boolean(field.options || $slots[slotNames(field.key)])"
      layout="placeholder"
      data-filter-condition
      :data-filter-keys="field.readonlyValue ? undefined : field.key"
      :data-filter-name="field.label"
    >
      <slot :name="slotNames(field.key)">
        <FilterSelect v-if="field.options" :model-value="values[field.key] ?? ''" :label="field.label" @update:model-value="setField(field.key, $event)">
          <option value="">全部</option>
          <option v-for="option in field.options" :key="optionValue(option)" :value="optionValue(option)">{{ optionLabel(option) }}</option>
        </FilterSelect>
        <input v-else-if="field.readonlyValue" :value="`${field.label} · ${field.readonlyValue}`" readonly />
        <input v-else :value="values[field.key] ?? ''" :placeholder="field.label" @input="setField(field.key, ($event.target as HTMLInputElement).value)" />
      </slot>
    </FilterField>
    <template #actions>
      <button v-if="resettable" type="button" class="btn btn-secondary" @click="emit('reset')">重置</button>
      <button type="submit" class="btn btn-primary">查询</button>
    </template>
  </FilterLayout>
</template>
