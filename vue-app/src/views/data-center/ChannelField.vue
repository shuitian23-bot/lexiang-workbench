<script setup lang="ts">
import FilterField from '@/components/content/FilterField.vue'
withDefaults(defineProps<{label:string;group?:boolean;layout?:'stacked'|'placeholder';hint?:string}>(),{group:false,layout:'stacked',hint:''})
</script>
<template><FilterField :label="label" :group="group" :layout="layout" :hint="hint" class="project-field"><slot /></FilterField></template>
<style scoped>
/* 与协议采购单的字段标签及独立控件一致，保留共享 FilterField 语义。 */
.project-field :deep(.cs-filter-field__label) { color:var(--color-text); font-size:var(--text-sm,13px); font-weight:700; }
.project-field[data-field-layout] :deep(input:not([type='checkbox'])),.project-field[data-field-layout] :deep(select) { border-radius:var(--radius,8px) !important; background:var(--color-surface); }
</style>
