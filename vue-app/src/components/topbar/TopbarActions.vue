<template>
  <div class="topbar-right">
    <button
      v-show="!aiOpen"
      type="button"
      class="ai-toggle ai-assistant-trigger"
      id="ai-toggle-btn"
      :class="{ active: aiOpen }"
      @click="$emit('toggle-ai')"
      title="打开 AI 助手"
      aria-label="打开 AI 助手"
    >
      <img class="ai-assistant-sparkle" :src="aiAssistantSparkle" alt="" aria-hidden="true" width="20" height="20" />
      <svg class="ai-assistant-static" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M10 2.8v2.4M5.8 5.1 4.5 3.8M14.2 5.1l1.3-1.3"/>
        <rect x="4" y="6" width="12" height="9" rx="3"/>
        <path d="M7.5 10h.01M12.5 10h.01M8 13h4"/>
      </svg>
      <span>AI 助手</span>
    </button>
  </div>
</template>

<script setup>
import aiAssistantSparkle from '../../assets/ai-assistant-sparkle.gif'

defineProps({
  aiOpen: {
    type: Boolean,
    default: false
  }
})
defineEmits(['toggle-ai'])
</script>

<style scoped>
.ai-toggle.ai-assistant-trigger {
  height: 36px;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border-color: var(--color-primary-border);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-primary) 14%, var(--color-surface)),
    color-mix(in srgb, var(--color-info) 8%, var(--color-surface)) 70%
  );
  color: var(--color-primary);
  font-weight: 700;
  box-shadow: 0 4px 12px color-mix(in srgb, var(--color-primary) 10%, transparent);
  transition: border-color .18s ease, box-shadow .18s ease, transform .18s ease;
}

.ai-toggle.ai-assistant-trigger:hover {
  border-color: var(--color-primary);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-primary) 20%, var(--color-surface)),
    color-mix(in srgb, var(--color-info) 12%, var(--color-surface)) 70%
  );
  box-shadow: 0 8px 16px color-mix(in srgb, var(--color-primary) 14%, transparent);
  transform: translateY(-1px);
}

.ai-toggle.ai-assistant-trigger:focus-visible {
  outline: none;
  box-shadow: var(--focus-ring);
}

.ai-assistant-static { display: none; }

@media (prefers-reduced-motion: reduce) {
  .ai-toggle.ai-assistant-trigger { transition: none; }
  .ai-toggle.ai-assistant-trigger:hover { transform: none; }
  .ai-assistant-sparkle { display: none; }
  .ai-assistant-static { display: block; }
}
</style>
