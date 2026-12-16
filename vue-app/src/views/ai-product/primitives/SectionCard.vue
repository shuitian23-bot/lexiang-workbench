<script setup lang="ts">
withDefaults(defineProps<{ size?: 'compact' | 'default' }>(), { size: 'default' })
</script>
<template>
  <section class="cs-section-card" :class="`size-${size}`">
    <slot name="header" />
    <div class="section-body"><slot /></div>
    <footer v-if="$slots.footer" class="section-footer"><slot name="footer" /></footer>
  </section>
</template>
<style scoped>
.cs-section-card {
  display: grid;
  gap: 16px;
  min-width: 0;
  margin: 0;
  padding: 20px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}
.size-compact {
  padding: 16px;
  border-radius: var(--radius-md);
}
.section-body {
  min-width: 0;
}
.section-footer {
  padding-top: 16px;
  border-top: 1px solid var(--color-border-subtle);
}
</style>
