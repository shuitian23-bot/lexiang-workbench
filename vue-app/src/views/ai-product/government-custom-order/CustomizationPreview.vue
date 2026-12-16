<script setup lang="ts">
import coverModel from '@/assets/government-custom-order/a-cover-model.jpg'
import bootModel from '@/assets/government-custom-order/boot-model.jpg'
import engravingModel from '@/assets/government-custom-order/c-engraving-clean.jpg'
import type { Art, OptionId, Position } from './configuration'

const props = defineProps<{
  kind: OptionId
  art?: Art | null
  engraving?: string
  font?: string
  editable?: boolean
}>()

const emit = defineEmits<{ move: [position: Position] }>()
let drag: { x: number; y: number; position: Position } | undefined

function move(x: number, y: number) {
  const current = props.art?.position
  if (!props.editable || !current) return
  const position = { x: Math.max(-20, Math.min(20, x)), y: Math.max(-15, Math.min(15, y)) }
  if (current.x !== position.x || current.y !== position.y) emit('move', position)
}

function startDrag(event: PointerEvent) {
  if (!props.editable || !props.art || event.button !== 0) return
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  drag = { x: event.clientX, y: event.clientY, position: { ...props.art.position } }
}

function dragArt(event: PointerEvent) {
  if (drag && (event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) {
    move(drag.position.x + event.clientX - drag.x, drag.position.y + event.clientY - drag.y)
  }
}

function moveWithKeys(event: KeyboardEvent) {
  const offsets: Record<string, Position> = {
    ArrowLeft: { x: -2, y: 0 },
    ArrowRight: { x: 2, y: 0 },
    ArrowUp: { x: 0, y: -2 },
    ArrowDown: { x: 0, y: 2 }
  }
  const delta = offsets[event.key]
  if (!delta || !props.art) return
  event.preventDefault()
  move(props.art.position.x + delta.x, props.art.position.y + delta.y)
}
</script>

<template>
  <div v-if="kind === 'engrave'" class="mockup engraving">
    <img :src="engravingModel" alt="C 面刻字位置示意" />
    <span :style="{ fontFamily: font }">{{ engraving || '企业专属 Slogan' }}</span>
  </div>
  <div v-else class="mockup image-mockup" :class="kind">
    <img class="base" :src="kind === 'cover' ? coverModel : bootModel" :alt="kind === 'cover' ? 'A 面喷绘位置示意' : '开机画面位置示意'" />
    <div v-if="art" class="art">
      <component
        :is="editable ? 'button' : 'div'"
        :type="editable ? 'button' : undefined"
        :aria-label="editable ? '调整图片位置，使用方向键移动' : undefined"
        class="art-layer"
        :class="{ editable }"
        @pointerdown="startDrag"
        @pointermove="dragArt"
        @lostpointercapture="drag = undefined"
        @keydown="moveWithKeys"
      >
        <img
          :src="art.url"
          alt="已上传的定制图片"
          draggable="false"
          :style="{ transform: `translate(${art.position.x}px, ${art.position.y}px)` }"
        />
      </component>
    </div>
    <template v-if="kind === 'cover' && art">
      <img :src="coverModel" alt="" class="brand-layer thinkpad-mark" />
      <img :src="coverModel" alt="" class="brand-layer lenovo-mark" />
    </template>
  </div>
</template>

<style scoped>
.mockup { position: relative; width: 100%; max-width: 360px; margin: 0 auto; overflow: hidden; border-radius: var(--radius-md); }
.image-mockup { aspect-ratio: 360 / 260; background: var(--color-bg-subtle); }
.base, .engraving img { display: block; width: 100%; height: 100%; object-fit: cover; }
.art { position: absolute; overflow: hidden; }
.cover .art { inset: 18.3% 17.2% 18.9% 17.3%; border-radius: 8px; }
.boot .art { inset: 27% 16.5% 13.5% 14.5%; border-radius: 4px; }
.art-layer { display: block; position: absolute; inset: 0; width: 100%; padding: 0; border: 0; background: transparent; }
.art-layer img { position: absolute; inset: -12% auto auto -12%; width: 124%; height: 124%; object-fit: cover; pointer-events: none; }
.art-layer.editable { cursor: grab; touch-action: none; }
.art-layer.editable:active { cursor: grabbing; }
.art-layer:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -3px; }
.brand-layer { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.thinkpad-mark { clip-path: inset(19.5% 66% 59.7% 18%); }
.lenovo-mark { clip-path: inset(62.5% 15% 19.5% 78%); }
.engraving { aspect-ratio: 1.9; }
.engraving span { position: absolute; top: 31%; left: 42%; width: 47%; overflow: hidden; color: var(--color-on-primary); font-size: 12px; font-weight: 700; text-align: center; white-space: nowrap; }
</style>
