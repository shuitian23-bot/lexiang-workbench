<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Pagination from '@/components/content/Pagination.vue'
const props = withDefaults(defineProps<{page:number;pageSize:number;total:number;sizes?:number[];unit?:string}>(),{sizes:()=>[],unit:'条'})
const emit=defineEmits<{'update:page':[number];'update:pageSize':[number]}>()
const pages=computed(()=>Math.max(1,Math.ceil(props.total/props.pageSize)))
const jump=ref(props.page)
watch(()=>props.page,p=>{jump.value=p})
function submit(){emit('update:page',Math.max(1,Math.min(pages.value,Math.trunc(Number(jump.value)||1))))}
function changeSize(value:string){emit('update:pageSize',Number(value));emit('update:page',1)}
</script>
<template>
  <div v-if="total" class="channel-pagination">
    <span v-if="sizes.length" class="page-summary">每页 <select class="page-size" :value="pageSize" aria-label="每页条数" @change="changeSize(($event.target as HTMLSelectElement).value)"><option v-for="s in sizes" :key="s" :value="s">{{ s }}</option></select> {{ unit }}</span>
    <Pagination :page="page" :page-size="pageSize" :total="total" @update:page="emit('update:page',$event)" />
    <form class="jump" @submit.prevent="submit"><button type="button" :disabled="page<=1" @click="emit('update:page',1)">首页</button><button type="button" :disabled="page>=pages" @click="emit('update:page',pages)">尾页</button><label>跳至<input v-model="jump" type="number" min="1" :max="pages" aria-label="跳转页码" />页</label><button type="submit">跳转</button></form>
  </div>
</template>
<style scoped>
.channel-pagination { display:flex; justify-content:flex-end; align-items:center; flex-wrap:wrap; gap:var(--space-3,12px); font-size:var(--text-sm,13px); }
.page-summary { display:inline-flex; align-items:center; gap:4px; color:var(--color-text-secondary); margin-right:auto; }
.page-size { height:32px; padding:0 var(--space-2,8px); border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface); color:var(--color-text); font:inherit; }
.jump,.jump label { display:flex; align-items:center; gap:var(--space-2,8px); }
.jump button { height:36px; padding:0 var(--space-3,12px); border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface); color:var(--color-text); font:inherit; cursor:pointer; }
.jump button:disabled { opacity:.45; cursor:not-allowed; }
.jump input { width:56px; height:36px; padding:0 var(--space-2,8px); border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface); color:var(--color-text); font:inherit; }
.jump :is(input,button):focus-visible { outline:2px solid var(--color-primary); outline-offset:2px; }
</style>