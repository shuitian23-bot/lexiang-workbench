<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import StatusTag from '@/components/content/StatusTag.vue'
import { describeSchedule, formatScheduleTime } from '@/services/scheduleClock'
import { useScheduledTasksStore } from '@/stores/scheduledTasks'

const props = defineProps<{ owner: string }>()
defineEmits<{ configure: [] }>()
const store = useScheduledTasksStore()
const page = ref(1)
const size = 4
const pages = computed(() => Math.max(1, Math.ceil(store.tasks.length / size)))
const rows = computed(() => store.tasks.slice((page.value - 1) * size, page.value * size))
const example = computed(() => rows.value.find(task => task.nextAt)?.id || rows.value[0]?.id)
watch(() => store.tasks[0]?.id, () => { page.value = 1 })
</script>

<template>
  <section v-if="props.owner && props.owner === store.scope" class="agent-schedule-list" aria-label="我的定时任务">
    <div class="schedule-summary">
      <span>共 {{ store.tasks.length }} 项 · 北京时间 · 演示</span>
      <button type="button" class="schedule-action" @click="$emit('configure')">配置定时任务</button>
    </div>
    <p v-if="store.error" role="alert">{{ store.error }}</p>
    <template v-else-if="rows.length">
      <ul>
        <li v-for="task in rows" :key="task.id" :data-task-id="task.id">
          <div class="schedule-heading">
            <b>{{ task.title }}</b>
            <StatusTag :tone="task.cancelledAt ? 'neutral' : task.nextAt ? 'primary' : 'success'">
              {{ task.cancelledAt ? '已停用' : task.nextAt ? '进行中' : '已完成' }}
            </StatusTag>
          </div>
          <div class="schedule-times">
            <span>{{ task.id }} · {{ describeSchedule(task.rule) }}</span>
            <span v-if="task.nextAt">下次 {{ formatScheduleTime(task.nextAt).slice(5) }}</span>
            <span v-else-if="task.runs.length">上次 {{ formatScheduleTime(task.runs[0].at).slice(5) }}</span>
          </div>
        </li>
      </ul>
      <nav v-if="pages > 1" aria-label="定时任务分页">
        <button type="button" class="schedule-action" :disabled="page === 1" @click="page--">上一页</button>
        <span aria-live="polite">{{ page }} / {{ pages }}</span>
        <button type="button" class="schedule-action" :disabled="page === pages" @click="page++">下一页</button>
      </nav>
      <p>可以问“查看 {{ example }} 的执行结果”<template v-if="rows.some(task => task.nextAt)">，或说“停用 {{ example }}”，核对后回复“确认停用”</template>。</p>
    </template>
    <p v-else>还没有定时任务。告诉我想做什么、什么时候执行即可开始配置。</p>
  </section>
</template>

<style scoped>
.agent-schedule-list {
  min-width: 0;
  margin-top: var(--space-2, 8px);
  font-size: var(--text-xs, 12px);
  color: var(--color-text-secondary);
}
.schedule-heading, .schedule-summary, .schedule-times, nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-1, 4px) var(--space-2, 8px);
}
.schedule-heading b {
  color: var(--color-text);
  font-size: var(--text-sm, 13px);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.schedule-heading .cs-status-tag { flex: none; }
.schedule-summary, .schedule-times { flex-wrap: wrap; }
.schedule-times { margin-top: var(--space-1, 4px); }
.agent-schedule-list ul { list-style: none; padding: 0; margin: var(--space-2, 8px) 0; }
.agent-schedule-list li {
  margin: 0;
  padding: var(--space-2, 8px) 0;
  border-top: 1px solid var(--color-border-subtle);
}
.agent-schedule-list p { margin: var(--space-2, 8px) 0 0; }
.schedule-action {
  background: none;
  border: 0;
  padding: var(--space-1, 4px) 0;
  font: inherit;
  color: var(--color-primary);
  cursor: pointer;
}
.schedule-action:hover:not(:disabled) { text-decoration: underline; }
.schedule-action:focus-visible { outline: 2px solid var(--color-primary); }
.schedule-action:disabled { color: var(--color-text-secondary); cursor: default; }
nav { justify-content: flex-end; gap: var(--space-3, 12px); }
</style>
