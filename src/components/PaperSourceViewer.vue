<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { GripHorizontal, X } from 'lucide-vue-next'
import { isTopOverlay, popOverlay, pushOverlay } from '../utils/dom'

const props = defineProps<{ image: string; answerImage: string }>()
const emit = defineEmits<{ close: [] }>()

type PanelKey = 'source' | 'answer'

const token = Symbol('paper-source-viewer')
const offsets = ref<Record<PanelKey, { x: number; y: number }>>({ source: { x: 0, y: 0 }, answer: { x: 0, y: 0 } })

let drag: { key: PanelKey; startX: number; startY: number; originX: number; originY: number } | null = null

function startDrag(key: PanelKey, event: PointerEvent) {
  if (event.button !== 0) return
  drag = { key, startX: event.clientX, startY: event.clientY, originX: offsets.value[key].x, originY: offsets.value[key].y }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onDrag(key: PanelKey, event: PointerEvent) {
  if (!drag || drag.key !== key) return
  offsets.value[key] = {
    x: drag.originX + event.clientX - drag.startX,
    y: drag.originY + event.clientY - drag.startY
  }
}

function endDrag() {
  drag = null
}

function panelStyle(key: PanelKey): Record<string, string> {
  return { transform: `translate(${offsets.value[key].x}px, ${offsets.value[key].y}px)` }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !isTopOverlay(token)) return
  event.stopPropagation()
  emit('close')
}

onMounted(() => {
  pushOverlay(token)
  document.addEventListener('keydown', onKeydown, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true)
  popOverlay(token)
})
</script>

<template>
  <teleport to="body">
    <div class="source-viewer" role="dialog" aria-modal="true" aria-label="查看原图">
      <div class="source-viewer-bar">
        <span class="source-viewer-tip">按住标题栏可随意拖动两张图片，方便比对</span>
        <button type="button" class="btn btn-ghost btn-icon" title="关闭" @click="emit('close')">
          <X :size="16" />
        </button>
      </div>

      <div class="source-viewer-stage">
        <section class="source-card source-card--left" :style="panelStyle('source')">
          <header
            class="source-card-head"
            @pointerdown="startDrag('source', $event)"
            @pointermove="onDrag('source', $event)"
            @pointerup="endDrag"
            @pointercancel="endDrag"
          >
            <GripHorizontal :size="14" />
            <span>原图裁剪</span>
          </header>
          <div class="source-card-body">
            <img v-if="props.image" :src="props.image" alt="原图裁剪" draggable="false" />
            <div v-else class="hint">没有原图</div>
          </div>
        </section>

        <section class="source-card source-card--right" :style="panelStyle('answer')">
          <header
            class="source-card-head"
            @pointerdown="startDrag('answer', $event)"
            @pointermove="onDrag('answer', $event)"
            @pointerup="endDrag"
            @pointercancel="endDrag"
          >
            <GripHorizontal :size="14" />
            <span>答案原图</span>
          </header>
          <div class="source-card-body">
            <img v-if="props.answerImage" :src="props.answerImage" alt="答案原图" draggable="false" />
            <div v-else class="hint">还没有答案图片，可在「参考答案」右侧导入</div>
          </div>
        </section>
      </div>
    </div>
  </teleport>
</template>

<style scoped>
.source-viewer {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  flex-direction: column;
  background: rgba(15, 23, 42, 0.5);
}
.source-viewer-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  background: #fff;
  border-bottom: 1px solid var(--border);
}
.source-viewer-tip {
  color: var(--text-2);
  font-size: 12.5px;
}
.source-viewer-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.source-card {
  position: absolute;
  top: 24px;
  width: min(46vw, 560px);
  max-height: calc(100% - 48px);
  display: flex;
  flex-direction: column;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}
.source-card--left {
  left: 4vw;
}
.source-card--right {
  left: 52vw;
}
.source-card-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  background: #f7f8fb;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.source-card-head:active {
  cursor: grabbing;
}
.source-card-body {
  min-height: 0;
  overflow: auto;
  padding: 10px;
}
.source-card-body img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 6px;
  background: #fff;
}
</style>
