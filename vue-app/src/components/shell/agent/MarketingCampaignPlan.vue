<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import SectionCard from '@/components/content/SectionCard.vue'
import SectionHeader from '@/components/content/SectionHeader.vue'
import { pocSessionStorage } from '@/services/pocStorage'
import {
  campaignFieldErrors, campaignFields, campaignSections, type CampaignPlan
} from '@/services/marketingCampaignPlan'

const props = defineProps<{ plan: CampaignPlan; editable: boolean; editing: boolean; draftKey: string; dirty?: boolean }>()
const emit = defineEmits<{
  'update:editing': [state: boolean]
  'update:dirty': [state: boolean]
  save: [plan: CampaignPlan]
}>()
const editingPlan = computed(() => props.editable && props.editing)
const sections = computed(() => campaignSections(props.plan))
const draft = ref({ ...props.plan })
const checked = ref(false)
const errors = computed(() => checked.value ? campaignFieldErrors(draft.value) : {})
const form = ref<HTMLFormElement>()
const editButton = ref<HTMLButtonElement>()

const cacheKey = computed(() => 'marketing-expert-plan-draft:v1:' + props.draftKey)
const cacheWarning = ref('')
const dirty = computed(() => props.editable && campaignFields.some(({ key }) => draft.value[key].trim() !== props.plan[key]))
const description = computed(() => {
  if (editingPlan.value) return '本次演示固定人群、券档和预算。保存后，请核对新版本。'
  return dirty.value ? '有未保存的修改。点击「修改方案」继续编辑。' : undefined
})

// This temporary copy is scoped to one browser tab, task and version.
// It is never used in place of the saved plan when viewing or approving a task.
function loadDraft() {
  const plan = { ...props.plan }
  if (!props.editable) return plan
  try {
    const stored = JSON.parse(pocSessionStorage.getItem(cacheKey.value) || 'null')
    for (const { key } of campaignFields) {
      if (typeof stored?.[key] === 'string') plan[key] = stored[key]
    }
  } catch {
    cacheWarning.value = '无法读取临时草稿，当前显示已保存的方案。'
  }
  return plan
}

function clearDraft(key: string) {
  try {
    pocSessionStorage.removeItem(key)
  } catch {
    cacheWarning.value = '无法清除浏览器中的临时草稿。'
  }
}

watch([cacheKey, () => props.editable], () => {
  cacheWarning.value = ''
  draft.value = loadDraft()
  checked.value = false
}, { immediate: true })

watch([cacheKey, dirty], ([, value]) => emit('update:dirty', value), { immediate: true })

watch(draft, value => {
  if (!editingPlan.value) return
  if (!dirty.value) return clearDraft(cacheKey.value)
  try {
    pocSessionStorage.setItem(cacheKey.value, JSON.stringify(value))
    cacheWarning.value = ''
  } catch {
    cacheWarning.value = '无法暂存修改，请先保存方案再离开。'
  }
}, { deep: true, flush: 'sync' })

watch(editingPlan, async (editing, previouslyEditing) => {
  checked.value = false
  await nextTick()
  if (editing) form.value?.querySelector('input')?.focus()
  else if (previouslyEditing) editButton.value?.focus()
}, { immediate: true })

function cancel() {
  draft.value = { ...props.plan }
  emit('update:editing', false)
}

async function save() {
  if (!editingPlan.value || !dirty.value) return
  checked.value = true
  if (Object.keys(errors.value).length) {
    await nextTick()
    form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  const updated = { ...draft.value }
  for (const { key } of campaignFields) updated[key] = updated[key].trim()
  const key = cacheKey.value
  emit('save', updated)
  await nextTick()
  if (!form.value || !editingPlan.value || key !== cacheKey.value) clearDraft(key)
}
</script>

<template>
  <SectionCard class="campaign-plan" size="compact" data-testid="campaign-plan">
    <template #header>
      <SectionHeader
        :title="editingPlan ? '修改方案' : '方案明细'"
        :description="description"
      >
        <template v-if="editable && !editingPlan" #actions>
          <button ref="editButton" type="button" class="btn btn-secondary" @click="emit('update:editing', true)">修改方案</button>
        </template>
      </SectionHeader>
    </template>
    <p v-if="cacheWarning" class="cache-warning" role="alert">{{ cacheWarning }}</p>
    <form v-if="editingPlan" ref="form" class="editor" novalidate @submit.prevent="save">
      <div
        v-for="{ key, label } in campaignFields" :key="key"
        :class="{ 'full-row': key !== 'pushName' && key !== 'smsName' }"
      >
        <label :for="'campaign-field-' + key">{{ label }}</label>
        <textarea
          v-if="key === 'copy'" :id="'campaign-field-' + key"
          v-model="draft[key]" rows="4" required class="form-input"
          :aria-invalid="Boolean(errors[key])" :aria-describedby="errors[key] ? 'campaign-error-' + key : undefined"
        />
        <input
          v-else :id="'campaign-field-' + key" v-model="draft[key]"
          :type="key === 'landingPage' ? 'url' : 'text'" required class="form-input"
          :aria-invalid="Boolean(errors[key])" :aria-describedby="errors[key] ? 'campaign-error-' + key : undefined"
        />
        <p v-if="errors[key]" :id="'campaign-error-' + key" role="alert">{{ errors[key] }}</p>
      </div>
      <div class="editor-actions full-row">
        <button type="button" class="btn btn-secondary" @click="cancel">取消</button>
        <button type="submit" class="btn btn-primary" :disabled="!dirty">保存修改</button>
      </div>
    </form>
    <template v-else>
      <details v-for="section in sections" :key="section.title" class="plan-section">
        <summary>
          <strong>{{ section.title }}</strong>
          <span>{{ section.hint }}</span>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M4 6l4 4 4-4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </summary>
        <dl>
          <div v-for="row in section.rows" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd>
              <a v-if="row.link" :href="row.value" target="_blank" rel="noopener noreferrer">{{ row.value }}</a>
              <template v-else>{{ row.value }}</template>
            </dd>
          </div>
        </dl>
      </details>
    </template>
  </SectionCard>
</template>

<style scoped>
.campaign-plan {
  container-type: inline-size;
  min-width: 0;
  font-size: var(--text-sm, 13px);
  line-height: 1.6;
}
.plan-section {
  border-top: 1px solid var(--color-border-subtle);
}
.plan-section summary {
  display: grid;
  grid-template-columns: 7em minmax(0, 1fr) auto;
  gap: var(--space-2, 8px);
  align-items: center;
  padding: var(--space-2, 8px) 0;
  list-style: none;
  color: var(--color-text-secondary);
  cursor: pointer;
}
.plan-section summary::-webkit-details-marker { display: none; }
.plan-section strong {
  color: var(--color-text);
  font-weight: 600;
  font-size: var(--text-md, 14px);
}
.plan-section summary:hover strong,
.plan-section[open] strong,
.plan-section a { color: var(--color-primary); }
.plan-section summary:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 1px;
}
.plan-section[open] svg { transform: rotate(180deg); }
.plan-section dl {
  margin: 0 0 var(--space-3, 12px);
  padding: var(--space-3, 12px);
  background: var(--color-bg-subtle);
  border-radius: var(--radius-md);
}
.plan-section dl > div {
  display: grid;
  grid-template-columns: 7em minmax(0, 1fr);
  gap: var(--space-2, 8px);
}
.plan-section dl > div + div { margin-top: var(--space-2, 8px); }
.plan-section dt { color: var(--color-text-secondary); }
.plan-section dd { margin: 0; overflow-wrap: anywhere; white-space: pre-line; }
.editor {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3, 12px);
}
.editor > div { min-width: 0; }
.editor .full-row { grid-column: 1 / -1; }
.editor label {
  display: block;
  margin-bottom: var(--space-1, 4px);
  font-weight: 500;
}
.editor .form-input { box-sizing: border-box; min-width: 0; width: 100%; }
.editor textarea.form-input {
  height: auto;
  min-height: 5em;
  padding-block: var(--space-2, 8px);
  resize: vertical;
  font-family: inherit;
  line-height: 1.6;
}
.editor .form-input[aria-invalid="true"] { border-color: var(--color-danger); }
.cache-warning, .editor p[role="alert"] {
  margin: var(--space-1, 4px) 0 0;
  color: var(--color-danger);
  font-size: var(--text-xs, 12px);
}
.editor-actions {
  display: flex;
  gap: var(--space-2, 8px);
  justify-content: flex-end;
  flex-wrap: wrap;
}
@container (max-width: 479px) {
  .editor, .plan-section dl > div { grid-template-columns: minmax(0, 1fr); }
  .plan-section dl > div { gap: 0; }
  .plan-section summary { grid-template-columns: minmax(0, 1fr) auto; row-gap: 0; }
  .plan-section summary span { grid-column: 1; }
  .plan-section summary svg { grid-column: 2; grid-row: 1 / 3; }
}
</style>
