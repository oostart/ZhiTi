<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Activity, Loader2, Square } from 'lucide-vue-next'
import { batchLayout } from '../store'
import { requestStopBatchRecognition } from '../utils/batchRecognition'

const open = ref(false)
const root = ref<HTMLElement>()

const percent = computed(() =>
  batchLayout.total ? Math.min(100, Math.round((batchLayout.done / batchLayout.total) * 100)) : 0
)
const hasActivity = computed(() => batchLayout.running || batchLayout.done > 0 || batchLayout.failed.length > 0)

function onDocumentClick(event: MouseEvent): void {
  if (!root.value || !root.value.contains(event.target as Node)) open.value = false
}

onMounted(() => document.addEventListener('click', onDocumentClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick))
</script>

<template>
  <div ref="root" class="job-center">
    <button class="btn btn-ghost btn-sm job-trigger" :class="{ active: open }" @click.stop="open = !open">
      <Loader2 v-if="batchLayout.running" :size="14" class="spin" />
      <Activity v-else :size="14" />
      <span>任务</span>
      <span v-if="batchLayout.running" class="job-badge">{{ batchLayout.done }}/{{ batchLayout.total }}</span>
    </button>

    <div v-if="open" class="job-popover" @click.stop>
      <div class="job-head">
        <strong>后台任务</strong>
        <span class="hint">关闭页面也会继续执行</span>
      </div>

      <div v-if="batchLayout.running" class="job-item">
        <div class="job-title">
          <Loader2 :size="13" class="spin" />
          <span>AI 识别 {{ batchLayout.current || '准备中…' }}</span>
        </div>
        <div class="job-bar"><span :style="{ width: percent + '%' }" /></div>
        <div class="job-meta">
          <span>{{ batchLayout.done }} / {{ batchLayout.total }} 题</span>
          <button class="btn btn-ghost btn-sm" @click="requestStopBatchRecognition"><Square :size="11" /> 停止</button>
        </div>
        <div v-if="batchLayout.failed.length" class="job-failed">
          失败 {{ batchLayout.failed.length }} 道：{{ batchLayout.failed.slice(0, 3).join('、') }}
        </div>
      </div>

      <div v-else-if="!hasActivity" class="job-empty">暂无进行中的任务</div>

      <div v-else class="job-item">
        <div class="job-title">上次识别：完成 {{ batchLayout.done }} / {{ batchLayout.total }} 题</div>
        <div v-if="batchLayout.failed.length" class="job-failed">
          失败 {{ batchLayout.failed.length }} 道：{{ batchLayout.failed.slice(0, 3).join('、') }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.job-center {
  position: relative;
}
.job-trigger.active {
  background: var(--accent-soft);
  color: var(--accent);
}
.job-badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--accent);
  color: #fff;
  font-size: 10.5px;
  display: inline-grid;
  place-items: center;
}
.job-popover {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  width: 320px;
  z-index: 70;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
  padding: 12px;
}
.job-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
  margin-bottom: 10px;
}
.job-item {
  border: 1px solid var(--border);
  border-radius: 9px;
  padding: 10px;
  background: var(--surface-2);
}
.job-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text);
}
.job-bar {
  height: 5px;
  margin: 9px 0 6px;
  border-radius: 4px;
  background: #e6e9f2;
  overflow: hidden;
}
.job-bar span {
  display: block;
  height: 100%;
  background: var(--accent);
  transition: width 0.3s;
}
.job-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--text-3);
}
.job-failed {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--warning);
}
.job-empty {
  padding: 16px 4px;
  color: var(--text-3);
  font-size: 12.5px;
  text-align: center;
}
</style>
