<template>
  <a
    v-if="page.externalUrl"
    class="nav-item nav-child-item nav-child-link"
    :href="page.externalUrl"
    target="_blank"
    rel="noopener noreferrer"
    :aria-label="page.label"
    :data-tooltip="fullLabelTooltip"
    data-tooltip-placement="right"
  >
    <span class="nav-menu-label">{{ visibleLabel }}</span>
  </a>
  <div
    v-else
    class="nav-item nav-child-item"
    :class="{ active: currentPageId === pageId }"
    :aria-current="currentPageId === pageId ? 'page' : undefined"
    :aria-label="page.label"
    :data-tooltip="fullLabelTooltip"
    data-tooltip-placement="right"
    role="button"
    tabindex="0"
    @click="emit('navigate', page.path, pageId)"
    @keydown.enter.prevent="emit('navigate', page.path, pageId)"
    @keydown.space.prevent="emit('navigate', page.path, pageId)"
  >
    <span class="nav-menu-label">{{ visibleLabel }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { sidebarMenuLabel } from './sidebarMenuLabels'

const props = defineProps({
  page: { type: Object, required: true },
  pageId: { type: String, required: true },
  currentPageId: { type: String, default: '' }
})
const emit = defineEmits(['navigate'])
const visibleLabel = computed(() => sidebarMenuLabel(props.page.label))
const fullLabelTooltip = computed(() => visibleLabel.value === props.page.label ? undefined : props.page.label)

</script>

<style scoped>
.nav-child-link { text-decoration: none; }
</style>
