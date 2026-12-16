<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

type PickerOption = { value: string; label: string; searchText?: string; meta?: string }
const props = defineProps<{
  id: string
  label: string
  options: PickerOption[]
  placeholder?: string
  fixed?: boolean
  invalid?: boolean
  describedBy?: string
}>()
const emit = defineEmits<{ commit: [] }>()
const model = defineModel<string>({ required: true })
const open = ref(false)
const active = ref(-1)
const list = ref<HTMLElement | null>(null)
const matches = computed(() => {
  const query = model.value.trim().toLowerCase()
  if (props.fixed || props.options.some(option => option.value === model.value)) return props.options
  return props.options.filter(option =>
    [option.label, option.searchText ?? ''].some(value => value.toLowerCase().includes(query))
  )
})

watch(matches, () => { active.value = -1 })

function close() {
  open.value = false
  active.value = -1
}

function move(step: number) {
  open.value = true
  const count = matches.value.length
  if (!count) return
  active.value = active.value < 0 ? (step > 0 ? 0 : count - 1) : (active.value + step + count) % count
  void nextTick(() => list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' }))
}

function choose(option: PickerOption) {
  if (model.value !== option.value) {
    model.value = option.value
    emit('commit')
  }
  close()
}

function keydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    move(event.key === 'ArrowDown' ? 1 : -1)
  } else if (event.key === 'Enter' && open.value && matches.value[active.value]) {
    event.preventDefault()
    choose(matches.value[active.value])
  } else if (props.fixed && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    if (open.value && matches.value[active.value]) choose(matches.value[active.value])
    else move(1)
  } else if (event.key === 'Escape' && open.value) {
    event.stopPropagation()
    close()
  }
}
</script>

<template>
  <div class="media-picker">
    <input
      v-if="!fixed"
      :id="id"
      v-model="model"
      type="search"
      role="combobox"
      autocomplete="off"
      :placeholder="placeholder"
      :aria-label="label"
      aria-autocomplete="list"
      :aria-controls="id + '-options'"
      :aria-expanded="open"
      :aria-invalid="invalid || undefined"
      :aria-describedby="describedBy"
      :aria-activedescendant="open && active >= 0 ? id + '-option-' + active : undefined"
      @focus="open = true"
      @click="open = true"
      @input="open = true"
      @change="emit('commit')"
      @blur="close"
      @keydown="keydown"
    />
    <button
      v-else
      :id="id"
      type="button"
      role="combobox"
      class="picker-trigger"
      :aria-label="label + ' · ' + (model || '全部')"
      :aria-expanded="open"
      :aria-controls="id + '-options'"
      :aria-activedescendant="open && active >= 0 ? id + '-option-' + active : undefined"
      @click="open ? close() : open = true"
      @blur="close"
      @keydown="keydown"
    >{{ label }} · {{ model || '全部' }}</button>
    <span class="media-chevron" aria-hidden="true"></span>
    <div v-show="open" class="media-popup">
      <ul :id="id + '-options'" ref="list" role="listbox" :aria-label="label + '选项'">
        <li
          v-for="(option, index) in matches"
          :id="id + '-option-' + index"
          :key="option.value"
          role="option"
          :aria-selected="option.value === model"
          :class="{ 'is-active': active === index }"
          @mousedown.prevent
          @click="choose(option)"
        >
          <span>{{ option.label }}</span>
          <small v-if="option.meta">{{ option.meta }}</small>
        </li>
      </ul>
      <p v-if="!matches.length" class="media-empty" role="status">未找到匹配的{{ label }}</p>
    </div>
  </div>
</template>

<style scoped>
.media-picker { position:relative; min-width:0; }
.media-picker input { width:100%; padding-inline-end:var(--space-8,32px); }
.picker-trigger { display:block; width:100%; min-width:0; border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface); color:var(--color-text-secondary); padding-inline:var(--space-3,12px) var(--space-8,32px); font:inherit; text-align:start; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer; }
.picker-trigger:focus-visible { outline:none; border-color:var(--color-primary); box-shadow:var(--focus-ring); }
.media-chevron {
  position:absolute;
  inset-inline-end:var(--space-4,16px);
  top:50%;
  width:6px;
  height:6px;
  border:solid var(--color-text-secondary);
  border-width:0 1px 1px 0;
  transform:translateY(-70%) rotate(45deg);
  pointer-events:none;
}
.media-popup {
  position:absolute;
  inset-inline:0;
  box-sizing:border-box;
  top:calc(100% + var(--space-1,4px));
  z-index:var(--z-dropdown,1000);
  border:1px solid var(--color-border);
  border-radius:var(--radius-md);
  background:var(--color-surface);
  box-shadow:var(--shadow-sm, var(--shadow-popover));
}
.media-popup ul { max-height:240px; margin:0; padding:var(--space-1,4px); overflow:auto; list-style:none; }
.media-popup li { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:var(--space-1,4px) var(--space-3,12px); min-height:var(--control-height-md,36px); padding:var(--space-1,4px) var(--space-2,8px); border-radius:var(--radius-sm); cursor:pointer; overflow-wrap:anywhere; }
.media-popup li:hover,.media-popup li.is-active { background:var(--color-bg-subtle); }
.media-popup li[aria-selected='true'] { background:var(--color-primary-subtle); color:var(--color-primary); }
.media-popup small,.media-empty { color:var(--color-text-secondary); font-size:var(--text-xs,12px); }
.media-empty { margin:0; padding:var(--space-2,8px) var(--space-3,12px); }
</style>
