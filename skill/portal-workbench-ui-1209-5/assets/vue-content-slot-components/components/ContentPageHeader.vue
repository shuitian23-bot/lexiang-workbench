<script setup lang="ts">
defineProps<{ title: string; description?: string; meta?: string; inlineStatus?: boolean }>()
</script>

<template>
  <header class="cs-page-header">
    <div
      class="cs-page-header__heading"
      :class="{ 'cs-page-header__heading--inline-status': inlineStatus && $slots.status }"
    >
      <h1 class="cs-page-header__title">{{ title }}</h1>
      <div v-if="inlineStatus && $slots.status" class="cs-page-header__inline-status">
        <slot name="status" />
      </div>
      <p v-if="description" class="cs-page-header__description">{{ description }}</p>
      <p v-if="meta" class="cs-page-header__meta">{{ meta }}</p>
      <slot v-if="!inlineStatus" name="status" />
    </div>
    <div v-if="$slots.actions" class="cs-page-header__actions"><slot name="actions" /></div>
  </header>
</template>
