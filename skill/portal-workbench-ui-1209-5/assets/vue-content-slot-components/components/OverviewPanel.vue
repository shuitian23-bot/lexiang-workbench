<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
</script>

<template>
  <section class="overview-panel" :aria-label="title">
    <header class="overview-panel__header">
      <div class="overview-panel__heading">
        <h2>{{ title }}</h2>
        <p v-if="description">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="overview-panel__actions"><slot name="actions" /></div>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.overview-panel {
  display: grid;
  gap: var(--space-3, 12px);
  min-width: 0;
  padding: var(--space-4, 16px);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-lg, 12px);
  background: var(--color-surface);
}
.overview-panel__header,
.overview-panel__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px) var(--space-3, 12px);
  min-width: 0;
}
.overview-panel__header { justify-content: space-between; }
.overview-panel__heading { align-items: baseline; }
.overview-panel__heading h2 { margin: 0; font-size: var(--text-md, 15px); font-weight: 650; }
.overview-panel__heading p { margin: 0; color: var(--color-text-secondary); font-size: var(--text-sm, 13px); }
.overview-panel__actions { margin-inline-start: auto; min-width: 0; }
</style>
