<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { MarketingExpertPocTask } from '@/services/marketingExpertPocTasks'
import type { CampaignAction } from '@/services/marketingCampaignLifecycle'

const props = defineProps<{ task: MarketingExpertPocTask }>()
const emit = defineEmits<{ decide: [id: string, action: CampaignAction, version: string, reason?: string] }>()
const rejectDialog = ref<HTMLDialogElement>()
const reason = ref('')
const approver = computed(() => props.task.status === 'pending' ? '项目负责人张敏' : '营销负责人李强')
function reject() {
  if (!reason.value.trim()) return
  emit('decide', props.task.id, 'reject', props.task.planVersion, reason.value.trim())
  rejectDialog.value?.close()
}
watch(() => [props.task.status, props.task.planVersion], () => rejectDialog.value?.close())
</script>

<template>
  <div class="approval-row" :data-receipt="task.id">
    <div class="receipt-info">
      <b>{{ task.title }}</b>
      <small :title="task.id">
        {{ task.campaign?.number || task.id.slice(0, 12) }} · {{ task.planVersion }}
        <template v-if="task.campaign && task.status === 'pending'"> · 待项目负责人张敏初审</template>
        <template v-else-if="task.status === 'final'"> · 初审通过，待营销负责人李强终审</template>
        <template v-else-if="task.status === 'pending'"> · 审批中</template>
      </small>
    </div>
    <span v-if="task.status === 'approved'" role="status" class="approved">
      审批通过，待启动
    </span>
    <span v-else-if="task.status === 'rejected'" role="status" class="rejected">已驳回，待修改</span>
    <div v-else-if="task.campaign" class="receipt-buttons">
      <button type="button" class="btn btn-secondary" @click="reason = ''; rejectDialog?.showModal()">模拟驳回</button>
      <button
        v-if="task.status === 'pending'" class="btn btn-secondary" type="button"
        @click="emit('decide', task.id, 'passOwner', task.planVersion)"
      >模拟初审通过</button>
      <button
        v-else-if="task.status === 'final'" class="btn btn-secondary" type="button"
        @click="emit('decide', task.id, 'approve', task.planVersion)"
      >模拟终审通过</button>
      <dialog ref="rejectDialog" class="reject-dialog" :aria-labelledby="'reject-' + task.id">
        <h2 :id="'reject-' + task.id">模拟驳回方案</h2>
        <p>{{ task.title }} · {{ task.planVersion }} · {{ approver }}</p>
        <label>驳回原因
          <textarea v-model="reason" maxlength="300" autofocus rows="3" placeholder="说明需要运营修改的内容" />
        </label>
        <div class="receipt-buttons">
          <button type="button" class="btn btn-secondary" @click="rejectDialog?.close()">取消</button>
          <button type="button" class="btn btn-primary" :disabled="!reason.trim()" @click="reject">确认驳回</button>
        </div>
      </dialog>
    </div>
    <button
      v-else type="button" class="btn btn-secondary"
      @click="emit('decide', task.id, 'approve', task.planVersion)"
    >模拟审批通过</button>
  </div>
</template>

<style scoped>
.approval-row, .receipt-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2, 8px);
}
.approval-row { justify-content: space-between; margin-top: var(--space-2, 8px); }
.receipt-info { min-width: 0; overflow-wrap: anywhere; }
.receipt-info small { display: block; color: var(--color-text-secondary); font-size: var(--text-xs, 12px); }
.approved { color: var(--color-success); }
.rejected { color: var(--color-danger); }
.reject-dialog {
  width: min(440px, calc(100% - 32px));
  box-sizing: border-box;
  padding: var(--space-5, 20px);
  margin: auto;
  background: var(--color-surface);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  overflow-wrap: anywhere;
}
.reject-dialog::backdrop { background: var(--color-text); opacity: 0.32; }
.reject-dialog h2 { font-size: var(--text-lg, 18px); margin: 0; }
.reject-dialog p { color: var(--color-text-secondary); }
.reject-dialog textarea {
  display: block;
  width: 100%;
  box-sizing: border-box;
  resize: vertical;
  padding: var(--space-2, 8px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  margin: var(--space-2, 8px) 0 var(--space-4, 16px);
  font: inherit;
}
.reject-dialog .receipt-buttons { justify-content: flex-end; }
</style>
