<script setup lang="ts">
import { ref } from 'vue'
import marketingAvatar from '../../../assets/marketing-expert-avatar.jpg'
import salesAvatar from '../../../assets/sales-expert-avatar.jpg'
import serviceAvatar from '../../../assets/service-expert-avatar.jpg'
import StatusTag from '../../content/StatusTag.vue'

defineProps<{ working: boolean }>()
const emit = defineEmits<{ 'select-marketing': [] }>()
const directory = ref<HTMLElement | null>(null)

const experts = [
  {
    key: 'marketing',
    name: '营销专家',
    avatar: marketingAvatar,
    description: '分析客群机会，起草活动方案，跟进审批、投放和复盘。',
    skills: ['机会分析', '活动策划', '任务跟进']
  },
  {
    key: 'sales',
    name: '销售专家',
    avatar: salesAvatar,
    description: '梳理客户的采购需求，协助选配产品和方案，准备报价草案。',
    skills: ['售前需求', '方案选配', '报价草拟']
  },
  {
    key: 'service',
    name: '客服专家',
    avatar: serviceAvatar,
    description: '查询订单与服务进度，处理常见问题，复杂问题转交人工。',
    skills: ['进度查询', '事项办理', '异常转人工']
  }
] as const

function focusMarketingEntry() {
  directory.value?.querySelector<HTMLButtonElement>('[data-testid="select-marketing-expert"]')?.focus()
}

defineExpose({ focusMarketingEntry })
</script>

<template>
  <section
    ref="directory"
    class="expert-directory"
    data-testid="workbench-expert-directory"
    aria-labelledby="expert-selection-title"
  >
    <div class="directory-content">
      <h1 id="expert-selection-title">选择专家</h1>
      <div class="directory-cards">
        <article
          v-for="expert in experts"
          :key="expert.key"
          class="directory-card"
          :class="{ 'available-card': expert.key === 'marketing' }"
          :aria-labelledby="`directory-${expert.key}-title`"
          :data-testid="`expert-card-${expert.key}`"
        >
          <div class="card-top">
            <img class="expert-avatar" :src="expert.avatar" alt="" width="72" height="72" />
            <StatusTag :tone="expert.key === 'marketing' ? 'primary' : 'neutral'">
              {{ expert.key === 'marketing' ? (working ? '处理中' : '可用') : '建设中' }}
            </StatusTag>
          </div>
          <h2 :id="`directory-${expert.key}-title`">{{ expert.name }}</h2>
          <p>{{ expert.description }}</p>
          <ul class="expert-skills" :aria-label="`${expert.name}能力`">
            <li v-for="skill in expert.skills" :key="skill">{{ skill }}</li>
          </ul>
          <button
            v-if="expert.key === 'marketing'"
            class="btn btn-primary marketing-entry"
            type="button"
            data-testid="select-marketing-expert"
            @click="emit('select-marketing')"
          >选择营销专家</button>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.expert-directory {
  container-type: inline-size;
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  background: var(--color-bg);
}

.directory-content {
  box-sizing: border-box;
  width: min(100%, 1104px);
  margin: auto;
  padding: clamp(24px, 5cqw, 60px) clamp(20px, 4cqw, 52px);
}

.directory-content h1 {
  margin: 0 0 var(--space-6, 24px);
  color: var(--color-text);
  font-size: var(--text-2xl, 24px);
  font-weight: 650;
  line-height: 1.3;
}

.directory-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4, 16px);
}

.directory-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  padding: clamp(16px, 2.3cqw, 24px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg, 12px);
  background: var(--color-surface);
}

.available-card {
  position: relative;
  border-color: color-mix(in srgb, var(--color-primary) 34%, var(--color-border));
}
.marketing-entry::after {
  position: absolute;
  inset: 0;
  content: '';
  border-radius: var(--radius-lg);
}
.available-card:hover, .available-card:focus-within {
  border-color: var(--color-primary);
  box-shadow: var(--focus-ring);
}
.marketing-entry.btn { position: static; }

.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3, 12px);
  width: 100%;
  margin-bottom: var(--space-5, 20px);
}

.expert-avatar {
  width: 72px;
  height: 72px;
  border-radius: var(--radius-lg, 12px);
  background: var(--color-surface-subtle);
  object-fit: cover;
}

.directory-card h2 {
  margin: 0;
  color: var(--color-text);
  font-size: var(--text-xl, 20px);
  font-weight: 650;
  line-height: 1.4;
}

.directory-card p {
  margin: var(--space-2, 8px) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm, 13px);
  line-height: 1.65;
}

.expert-skills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1, 4px);
  margin: var(--space-4, 16px) 0 0;
  padding: 0;
  list-style: none;
}

.expert-skills li {
  padding: var(--space-1, 4px) var(--space-2, 8px);
  border-radius: var(--radius-sm, 4px);
  background: var(--color-surface-subtle);
  color: var(--color-text-secondary);
  font-size: var(--text-xs, 12px);
  line-height: 1.4;
}

.marketing-entry {
  margin-top: var(--space-6, 24px);
}

@container (max-width: 719px) {
  .directory-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .expert-avatar {
    width: 56px;
    height: 56px;
  }
}

@container (max-width: 479px) {
  .directory-content {
    padding: var(--space-5, 20px) var(--space-4, 16px);
  }

  .directory-cards {
    grid-template-columns: minmax(0, 1fr);
  }

  .card-top {
    margin-bottom: var(--space-3, 12px);
  }
}
</style>
