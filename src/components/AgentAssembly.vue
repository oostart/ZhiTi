<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Copy, RefreshCw } from 'lucide-vue-next'
import { repository } from '../services/repository'
import { exportIdSet, questionById, ui } from '../store'
import { toast } from '../composables/toast'
import { copyText, getMcpStatus } from '../utils/mcp'
import { buildDraftPrompt, isAgentDraft, type AgentDraft } from '../utils/agentDraft'
import type { ExportFormat } from '../utils/exporters'

const props = defineProps<{ format: ExportFormat; showAnswer: boolean; showNumber: boolean; busy: boolean }>()
const emit = defineEmits<{ apply: [draft: AgentDraft] }>()
const request = ref('')
const selectedOnly = ref(false)
const copying = ref(false)
const loading = ref(false)
const failure = ref('')
const draft = ref<AgentDraft>()
const missing = computed(() => draft.value?.questionIds.filter((id) => !questionById.value.has(id)).length ?? 0)
const outside = computed(() => selectedOnly.value && draft.value?.questionIds.some((id) => !exportIdSet.value.has(id)))
let version = 0

async function loadDraft() {
  const current = ++version
  failure.value = ''
  loading.value = true
  try {
    const saved = await repository.getSetting<unknown>('export.agentDraft')
    if (current !== version) return
    if (saved != null && !isAgentDraft(saved)) throw new Error('草稿格式无效，请让 Agent 重新提交。')
    draft.value = saved ?? undefined
  } catch (error) {
    if (current !== version) return
    draft.value = undefined
    failure.value = error instanceof Error ? error.message : '读取组卷草稿失败，请重试。'
  } finally {
    if (current === version) loading.value = false
  }
}
watch(() => ui.agentDraftVersion, loadDraft, { immediate: true })

async function copyRequest() {
  copying.value = true
  try {
    const status = await getMcpStatus()
    if (!status.running) {
      toast('请先在「设置 → MCP 使用说明」启用服务，并连接你的 Agent。', 'warning')
      return
    }
    const prompt = buildDraftPrompt(
      request.value,
      selectedOnly.value ? ui.exportIds : [],
      props.format,
      props.showAnswer,
      props.showNumber
    )
    if (!(await copyText(prompt))) throw new Error('复制失败，请重试')
    toast('已复制组卷要求，粘贴给已连接知题的 Agent 后，在这里查看草稿。', 'success', 5000)
  } catch (error) {
    toast(error instanceof Error ? error.message : '读取 MCP 状态失败，请检查设置。', 'error')
  } finally {
    copying.value = false
  }
}
</script>

<template>
  <section class="assembly">
    <div class="hint">写下要求，复制给已连接知题 MCP 的 Agent。首次连接请查看「设置 → MCP 使用说明」。</div>
    <textarea
      class="input"
      v-model="request"
      aria-label="组卷要求"
      rows="2"
      maxlength="2000"
      placeholder="例如，初二数学一次函数练习，6 道选择、4 道填空，按难度递增。"
    />
    <div class="line">
      <label class="hint"
        ><input type="checkbox" v-model="selectedOnly" /> 仅从已选 {{ ui.exportIds.length }} 题中组卷</label
      >
      <button
        class="btn btn-sm"
        :disabled="copying || !request.trim() || (selectedOnly && !ui.exportIds.length)"
        @click="copyRequest"
      >
        <Copy :size="13" />复制组卷要求
      </button>
    </div>
    <div class="line result">
      <div v-if="loading" class="hint">正在读取草稿…</div>
      <div v-else-if="failure" class="hint">{{ failure }}</div>
      <div v-else-if="draft" class="preview">
        <strong>最新草稿 · {{ draft.title }}</strong>
        <div class="hint">
          {{ draft.questionIds.length }} 题 · {{ draft.format.toUpperCase() }} ·
          {{ draft.showAnswer ? '含答案' : '不含答案' }} · {{ draft.showNumber ? '编号' : '不加编号' }}
        </div>
        <div class="hint" v-if="outside">草稿包含已选范围以外的题，请让 Agent 重新组卷或取消范围限制。</div>
        <div class="hint" v-if="missing">有 {{ missing }} 道题不在当前题库，请等待同步或让 Agent 重新组卷。</div>
      </div>
      <span v-else class="hint">尚未收到草稿，Agent 提交后会自动显示。</span>
      <button class="btn btn-sm btn-ghost" :disabled="loading" @click="loadDraft" title="刷新草稿">
        <RefreshCw :size="13" />
      </button>
      <button
        v-if="draft"
        class="btn btn-sm btn-primary"
        :disabled="loading || busy || !!missing || outside"
        @click="emit('apply', draft)"
      >
        {{ ui.exportIds.length ? '替换当前选题' : '应用草稿' }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.assembly {
  padding: 12px 16px;
  display: grid;
  gap: 9px;
  border-bottom: 1px solid var(--zt-border-l3);
  background: var(--zt-bg-module-platform, #fafafa);
  max-height: 55%;
  overflow: auto;
  flex-shrink: 0;
}
textarea.input {
  height: auto;
  min-height: 54px;
  resize: vertical;
  line-height: 1.5;
}
.line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.line > :first-child {
  flex: 1;
  min-width: 110px;
}
.result {
  border-top: 1px solid var(--zt-border-l3);
  padding-top: 9px;
}
.preview {
  font-size: 13px;
  overflow-wrap: anywhere;
}
</style>
