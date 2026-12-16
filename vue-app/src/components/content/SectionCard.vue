<script setup lang="ts">
// Mapping of the Skill's existing CS-B003 reference; the public API is unchanged.
withDefaults(defineProps<{ size?: 'compact' | 'default'; disabled?: boolean }>(), { size: 'default', disabled: false })
</script>

<template>
  <section class="cs-section-card" :class="[`cs-section-card--${size}`, { 'is-disabled': disabled }]">
    <slot name="header" />
    <div class="cs-section-card__body"><slot /></div>
    <footer v-if="$slots.footer" class="cs-section-card__footer"><slot name="footer" /></footer>
  </section>
</template>

<style scoped>
.cs-section-card { min-width:0; margin:0; padding:var(--space-5,20px); border:1px solid var(--color-border); border-radius:var(--radius-lg); background:var(--color-surface); }
.cs-section-card--compact { padding:var(--space-4,16px); border-radius:var(--radius-md); }
.cs-section-card__body { min-width:0; margin-top:var(--space-4,16px); }
.cs-section-card__footer { margin-top:var(--space-4,16px); padding-top:var(--space-4,16px); border-top:1px solid var(--color-border); }
.cs-section-card.is-disabled { opacity:0.58; }
</style>
