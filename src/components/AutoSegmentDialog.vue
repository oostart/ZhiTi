<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ScanSearch, Sparkles } from 'lucide-vue-next'
import AppModal from './AppModal.vue'
import { state, ui } from '../store'
import { AUTO_SEGMENT_ENABLED } from '../services/autoSegment'

const router = useRouter()
const paper = computed(() => state.papers.find((item) => item.id === ui.autoSegmentPaperId) ?? null)

function close(): void {
  ui.autoSegmentPaperId = null
}

function startManual(): void {
  const id = ui.autoSegmentPaperId
  close()
  if (!id) return
  ui.activePaperId = id
  ui.view = 'cut'
  void router.push(`/papers/${id}/cut`)
}
</script>

<template>
  <AppModal v-if="ui.autoSegmentPaperId != null" title="自动切题（即将上线）" :width="620" :z-index="96" @close="close">
    <template #description> 为「{{ paper?.title || '当前试卷' }}」自动识别题目边界，预览确认后批量写入题库。 </template>

    <div class="auto-list">
      <div class="auto-row">
        <ScanSearch :size="16" />
        <div>
          <strong>逐页识别题目边界</strong>
          <p>视觉模型按页返回每道题的区域，跨页题与参考答案区会被自动标记。</p>
        </div>
      </div>
      <div class="auto-row">
        <Sparkles :size="16" />
        <div>
          <strong>先预览，再入库</strong>
          <p>识别结果先在原卷上展示，可勾选、微调后一次写入；手动切割的题目不受影响。</p>
        </div>
      </div>
      <div class="auto-row">
        <div class="auto-dot" />
        <div>
          <strong>需要视觉模型</strong>
          <p>按页调用，可能产生较多 API 消耗；请先在设置中配置支持识图的模型。</p>
        </div>
      </div>
    </div>

    <div class="auto-note">该功能正在开发中。本轮先保留入口，后续接入自动识别引擎后会在这里提供「开始识别」。</div>

    <template #actions>
      <button class="btn" @click="close">取消</button>
      <button class="btn btn-primary" @click="startManual">先手动框选</button>
      <button
        class="btn btn-ai"
        :disabled="!AUTO_SEGMENT_ENABLED"
        :title="AUTO_SEGMENT_ENABLED ? '开始识别' : '功能开发中'"
      >
        <ScanSearch :size="14" /> 开始识别
      </button>
    </template>
  </AppModal>
</template>

<style scoped>
.auto-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.auto-row {
  display: flex;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface-2);
  color: var(--accent);
}
.auto-row strong {
  color: var(--text);
  font-size: 13px;
}
.auto-row p {
  margin: 3px 0 0;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.6;
}
.auto-dot {
  width: 16px;
  height: 16px;
  margin-top: 2px;
  border-radius: 50%;
  border: 2px solid currentColor;
  flex-shrink: 0;
}
.auto-note {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--warning-soft);
  color: #8a5a00;
  font-size: 12px;
  line-height: 1.6;
}
</style>
