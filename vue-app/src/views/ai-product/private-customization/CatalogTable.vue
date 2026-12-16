<script setup lang="ts" generic="Row extends { id: string }">
defineProps<{
  columns: { key: string; label: string }[]
  rows: Row[]
  label: string
}>()
</script>

<template>
  <div class="catalog-table" role="region" :aria-label="label" tabindex="0">
    <table :aria-label="label">
      <thead>
        <tr><th v-for="column in columns" :key="column.key" scope="col">
          <slot :name="`header-${column.key}`">{{ column.label }}</slot>
        </th></tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td v-for="column in columns" :key="column.key">
            <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key as keyof Row] || '—' }}</slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.catalog-table { min-width: 0; overflow: auto; }
.catalog-table table { width: 100%; border-collapse: collapse; font-size: 13px; }
.catalog-table th, .catalog-table td { padding: 8px 12px; border-block-end: 1px solid var(--color-border-subtle); text-align: start; white-space: nowrap; }
.catalog-table th { height: 40px; background: var(--color-bg-subtle); color: var(--color-text-secondary); font-size: 12px; font-weight: 500; }
.catalog-table td { height: 48px; color: var(--color-text); }
.catalog-table tr:last-child td { border-bottom: 0; }
.catalog-table tbody tr:hover { background: var(--color-bg-subtle); }
.catalog-table :deep(input:is([type=checkbox], [type=radio])) { width: 15px; height: 15px; accent-color: var(--color-primary); box-shadow: none; }
</style>
