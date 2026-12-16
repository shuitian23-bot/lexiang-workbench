<script setup lang="ts">
import { computed } from 'vue'
import CustomizationPreview from './CustomizationPreview.vue'
import { fonts, options, type Art, type ImageOption, type OptionId } from './configuration'
import type { ProductDetailSnapshot } from './previewStorage'

const props = defineProps<{ preview: ProductDetailSnapshot; artwork: Partial<Record<ImageOption, Art>>; optionId?: OptionId; showServiceCopy?: boolean }>()
const serviceCopy: Record<OptionId, { description: string; example: string }> = {
  cover: { description: '机身 A 面烙印企业 LOGO，第一眼彰显品牌身份。', example: '企业 LOGO 烙印' },
  boot: { description: '开机即刻呈现品牌标识，每一次启动都是品牌亮相。', example: '企业开机画面' },
  engrave: { description: 'C 面激光镌刻 Slogan，细节承载企业理念', example: '企业 slogan' }
}
const missingArtwork: Record<ImageOption, string> = { cover: '尚未上传企业 LOGO', boot: '尚未上传开机画面' }
const chosenOptions = computed(() => options.filter(option => props.preview.selected.includes(option.id) && (!props.optionId || option.id === props.optionId)))
</script>

<template>
  <p v-if="!chosenOptions.length" class="state-copy">尚未选择定制项目。</p>
  <div v-else class="option-grid">
    <section v-for="option in chosenOptions" :key="option.id" class="option-card">
      <h3>{{ option.label }}</h3>
      <template v-if="showServiceCopy">
        <p>{{ serviceCopy[option.id].description }}</p>
        <p class="service-example">示例：{{ serviceCopy[option.id].example }}</p>
      </template>
      <template v-if="option.id === 'engrave'">
        <p>{{ preview.engraving ? preview.engraving + ' · ' + fonts.find(item => item.value === preview.font)?.label : '尚未填写刻字内容' }}</p>
        <CustomizationPreview kind="engrave" :engraving="preview.engraving" :font="preview.font" />
      </template>
      <template v-else>
        <p>{{ artwork[option.id]?.name || (showServiceCopy ? missingArtwork[option.id] : '尚未上传定制图片') }}</p>
        <CustomizationPreview :kind="option.id" :art="artwork[option.id]" />
      </template>
    </section>
  </div>
</template>

<style scoped>
.state-copy { margin: 0; color: var(--color-text-secondary); font-size: 13px; }
.option-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px; }
.option-card { min-width: 0; padding: 12px; border: 1px solid var(--color-border); border-radius: var(--radius-md); }
.option-card h3 { margin: 0; font-size: 14px; }
.option-card p { margin: 8px 0 12px; color: var(--color-text-secondary); font-size: 12px; overflow-wrap: anywhere; }
.option-card .service-example { color: var(--color-primary); }
</style>
