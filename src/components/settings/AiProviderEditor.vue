<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, Loader2, Plus, RefreshCw, Search, Trash2 } from 'lucide-vue-next'
import AppModal from '../AppModal.vue'
import { toast } from '../../composables/toast'
import { aiCredentialMask, aiKeyFor, saveAiProvider, security } from '../../store'
import {
  PROTOCOL_CHOICES,
  addableCatalogProviders,
  apiKeyIssue,
  cloneModels,
  credentialRefFor,
  discoverModels,
  modelInputFromId,
  providerFromCatalog,
  providerIssues,
  sanitizeApiKey,
  testConnection
} from '../../ai'
import type { AiCatalogProvider } from '../../ai/catalog'
import type { AiCredentialChange, AiModel, AiProviderConfig, AiRoute } from '../../ai/types'

const props = defineProps<{
  mode: 'add' | 'edit'
  initial: AiProviderConfig
  existingIds: readonly string[]
}>()

const emit = defineEmits<{ close: []; saved: []; delete: [] }>()

const draft = reactive<AiProviderConfig>({
  id: props.initial.id,
  displayName: props.initial.displayName,
  api: props.initial.api,
  baseURL: props.initial.baseURL,
  credentialRef: props.initial.credentialRef,
  models: cloneModels(props.initial.models)
})

/** 新增模式的两种来源：采用内置目录，或自己声明一个模型 API。 */
const addMode = ref<'catalog' | 'custom'>('catalog')
const catalogChoices = computed<AiCatalogProvider[]>(() => addableCatalogProviders(props.existingIds))
const chosenCatalogId = ref('')

function applyCatalog(id: string): void {
  chosenCatalogId.value = id
  if (!id) return
  const entry = catalogChoices.value.find((item) => item.id === id)
  if (!entry) return
  const provider = providerFromCatalog(entry.id)
  draft.id = provider.id
  draft.displayName = provider.displayName
  draft.api = provider.api
  draft.baseURL = provider.baseURL
  // 内置目录只提供端点与协议：模型目录留空，等用户探测或手动添加
  draft.models = []
  testModelId.value = ''
}

function switchMode(mode: 'catalog' | 'custom'): void {
  if (addMode.value === mode) return
  addMode.value = mode
  chosenCatalogId.value = ''
  draft.id = ''
  draft.displayName = ''
  draft.baseURL = ''
  draft.models = []
  keyDraft.value = ''
  keyRemoving.value = false
  discoveryOpen.value = false
  testResult.value = null
}

/** 已保存密钥的掩码预览；编辑已有服务商时才可能出现。 */
const savedMask = computed(() => (props.mode === 'edit' ? aiCredentialMask(props.initial.id) : null))
const keyDraft = ref('')
const keyRemoving = ref(false)
const showKey = ref(false)

const keyWarning = computed(() => {
  const value = sanitizeApiKey(keyDraft.value)
  return value ? apiKeyIssue(value) : null
})

/** 本次保存对凭据的动作：输入了新密钥 → 替换；点了清除 → 删除；否则保留。 */
const credentialChange = computed<AiCredentialChange>(() => {
  const value = sanitizeApiKey(keyDraft.value)
  if (value) return { kind: 'set', value }
  if (keyRemoving.value) return { kind: 'remove' }
  return { kind: 'keep' }
})

const keyStatusText = computed(() => {
  if (keyDraft.value) return '保存后将替换已存密钥'
  if (keyRemoving.value) return '保存后将删除已保存的密钥'
  if (savedMask.value)
    return security.keyStorage === 'plain' ? '已保存（凭据管理器不可用，当前为明文兜底）' : '已保存到系统凭据管理器'
  return '尚未配置密钥'
})

function stageRemoveKey(): void {
  keyDraft.value = ''
  keyRemoving.value = true
}

function undoRemoveKey(): void {
  keyRemoving.value = false
}

/** 探测/测试用的密钥：草稿优先，其次已保存的密钥（只用于出站请求，不回填输入框）。 */
function draftKey(): string {
  if (keyDraft.value) return sanitizeApiKey(keyDraft.value)
  if (keyRemoving.value) return ''
  return props.mode === 'edit' ? aiKeyFor(props.initial.id) : ''
}

// ---------- 模型列表 ----------

const newModelId = ref('')
const expanded = reactive<Record<string, boolean>>({})

function addModel(): void {
  const id = newModelId.value.trim()
  if (!id) return
  if (draft.models.some((model) => model.id === id)) {
    toast(`模型「${id}」已在列表中`, 'warning')
    return
  }
  draft.models.push({ id, name: id, input: modelInputFromId(id) })
  newModelId.value = ''
}

function removeModel(index: number): void {
  draft.models.splice(index, 1)
}

function moveModelRow(index: number, delta: number): void {
  const target = index + delta
  if (target < 0 || target >= draft.models.length) return
  const [moved] = draft.models.splice(index, 1)
  draft.models.splice(target, 0, moved)
}

function toggleInput(model: AiModel, modality: 'text' | 'image', checked: boolean): void {
  const next = new Set(model.input)
  if (checked) next.add(modality)
  else next.delete(modality)
  if (!next.size) {
    toast('至少要保留一种输入类型', 'warning')
    return
  }
  model.input = (['text', 'image'] as const).filter((item) => next.has(item))
}

// ---------- 获取可用模型 ----------

const discoveryOpen = ref(false)
const discovery = reactive({
  loading: false,
  error: '',
  query: '',
  candidates: [] as AiModel[],
  checked: [] as string[]
})

const filteredCandidates = computed(() => {
  const keyword = discovery.query.trim().toLowerCase()
  const rows = keyword
    ? discovery.candidates.filter(
        (model) => model.id.toLowerCase().includes(keyword) || model.name.toLowerCase().includes(keyword)
      )
    : discovery.candidates
  return rows
})

async function openDiscovery(): Promise<void> {
  discoveryOpen.value = true
  discovery.loading = true
  discovery.error = ''
  discovery.query = ''
  try {
    const models = await discoverModels({
      provider: draft.id || undefined,
      api: draft.api,
      baseURL: draft.baseURL,
      apiKey: draftKey() || undefined
    })
    discovery.candidates = models
    discovery.checked = models.map((model) => model.id).filter((id) => draft.models.some((item) => item.id === id))
    if (!models.length) discovery.error = '接口没有返回模型，请手动填写模型 ID'
  } catch (error) {
    discovery.candidates = []
    discovery.checked = []
    discovery.error = (error as Error).message || '获取模型列表失败'
  } finally {
    discovery.loading = false
  }
}

function toggleCandidate(id: string): void {
  discovery.checked = discovery.checked.includes(id)
    ? discovery.checked.filter((item) => item !== id)
    : [...discovery.checked, id]
}

/**
 * 采用勾选结果：
 * - 接口未列出的已配置模型保持不变；
 * - 勾选的保留/追加（已有条目沿用原来的容量与模态）；
 * - 取消勾选的移除。保存前不落盘。
 */
function applyDiscovery(): void {
  const listed = new Set(discovery.candidates.map((model) => model.id))
  const checked = new Set(discovery.checked)
  const next: AiModel[] = []
  for (const existing of draft.models) {
    if (!listed.has(existing.id)) next.push(existing)
    else if (checked.has(existing.id)) next.push(existing)
  }
  for (const candidate of discovery.candidates) {
    if (!checked.has(candidate.id)) continue
    if (next.some((model) => model.id === candidate.id)) continue
    next.push({ ...candidate, input: candidate.input.length ? candidate.input : modelInputFromId(candidate.id) })
  }
  if (!next.length) {
    toast('至少保留一个模型', 'warning')
    return
  }
  draft.models = next
  discoveryOpen.value = false
}

// ---------- 测试连接 ----------

const testing = ref(false)
const testModelId = ref(props.initial.models[0]?.id ?? '')
const testResult = ref<{ ok: boolean; text: string } | null>(null)
const testModel = computed(() => draft.models.find((model) => model.id === testModelId.value) ?? draft.models[0])

async function runTest(): Promise<void> {
  const model = testModel.value
  if (!model) {
    toast('请先添加模型，再测试连接', 'warning')
    return
  }
  const key = draftKey()
  if (!key) {
    toast('请先填写 API 密钥，再测试连接', 'warning')
    return
  }
  if (keyWarning.value) {
    testResult.value = { ok: false, text: keyWarning.value }
    return
  }
  const route: AiRoute = {
    provider: draft.id || 'draft',
    displayName: draft.displayName || draft.id || '草稿',
    api: draft.api,
    baseURL: draft.baseURL,
    model: model.id,
    input: [...model.input],
    apiKey: key,
    temperature: 0.2
  }
  testing.value = true
  testResult.value = null
  try {
    const result = await testConnection(route)
    testResult.value = {
      ok: true,
      text:
        result.modelCount !== null
          ? `连接成功 · 延迟 ${result.latencyMs} ms · 接口返回 ${result.modelCount} 个可用模型`
          : `连接成功 · 延迟 ${result.latencyMs} ms · 模型回复：${(result.reply || '').slice(0, 24)}`
    }
  } catch (error) {
    testResult.value = { ok: false, text: (error as Error).message || '连接失败' }
  } finally {
    testing.value = false
  }
}

// ---------- 保存 ----------

const saving = ref(false)
const showIssues = ref(false)
const protocolLabel = computed(
  () => PROTOCOL_CHOICES.find((choice) => choice.id === draft.api)?.label ?? 'OpenAI Chat Completions'
)

const issues = computed(() => {
  const id = draft.id.trim()
  const provider: AiProviderConfig = {
    id: id || '0',
    displayName: draft.displayName,
    api: draft.api,
    baseURL: draft.baseURL,
    credentialRef: credentialRefFor(id || '0'),
    models: draft.models
  }
  return providerIssues(provider)
})

async function save(): Promise<void> {
  const id = draft.id.trim()
  if (props.mode === 'add' && props.existingIds.includes(id)) {
    toast(`Provider ID「${id}」已存在，请换一个或直接编辑已有服务商`, 'warning', 5200)
    return
  }
  // 数字输入清空后会变成空串：保存前剔除无效容量，避免误报校验错误
  const models = draft.models.map((model) => {
    const cleaned: AiModel = {
      id: model.id.trim(),
      name: model.name.trim() || model.id.trim(),
      input: [...model.input]
    }
    if (typeof model.contextWindow === 'number' && Number.isInteger(model.contextWindow) && model.contextWindow > 0) {
      cleaned.contextWindow = model.contextWindow
    }
    if (typeof model.maxTokens === 'number' && Number.isInteger(model.maxTokens) && model.maxTokens > 0) {
      cleaned.maxTokens = model.maxTokens
    }
    return cleaned
  })
  const provider: AiProviderConfig = {
    id,
    displayName: draft.displayName.trim(),
    api: draft.api,
    baseURL: draft.baseURL.trim(),
    credentialRef: credentialRefFor(id),
    models
  }
  showIssues.value = true
  const problem = providerIssues(provider)[0]
  if (problem) {
    toast(problem, 'warning', 5600)
    return
  }
  if (keyWarning.value) {
    toast(keyWarning.value, 'warning', 5600)
    return
  }
  saving.value = true
  try {
    await saveAiProvider(provider, credentialChange.value)
    toast('模型提供商已保存', 'success')
    emit('saved')
  } catch (error) {
    toast('保存失败：' + ((error as Error).message || '未知错误'), 'error', 5600)
  } finally {
    saving.value = false
  }
}

const title = computed(() =>
  props.mode === 'add' ? '添加模型提供商' : `编辑 ${props.initial.displayName || props.initial.id}`
)
const description = computed(() =>
  props.mode === 'add'
    ? '从内置目录采用一个服务商，或声明一个自定义的模型 API；内置目录只提供端点与协议，模型需从接口获取或手动添加。'
    : '修改端点、模型目录与凭据；Provider ID 创建后不可更改。'
)
</script>

<template>
  <AppModal :title="title" :width="720" :z-index="1100" @close="emit('close')">
    <template #description>{{ description }}</template>

    <div class="editor">
      <div v-if="mode === 'add'" class="field">
        <label class="label">添加方式</label>
        <div class="segmented" style="width: 100%">
          <button
            :class="{ active: addMode === 'catalog' }"
            :disabled="!catalogChoices.length"
            @click="switchMode('catalog')"
          >
            内置服务商
          </button>
          <button :class="{ active: addMode === 'custom' }" @click="switchMode('custom')">自定义模型 API</button>
        </div>
        <div v-if="!catalogChoices.length" class="hint" style="margin-top: 4px">
          内置服务商都已添加，可声明一个自定义模型 API。
        </div>
      </div>

      <div v-if="mode === 'add' && addMode === 'catalog'" class="field">
        <label class="label">服务商</label>
        <select
          :value="chosenCatalogId"
          class="select"
          @change="applyCatalog(($event.target as HTMLSelectElement).value)"
        >
          <option value="">选择内置服务商…</option>
          <option v-for="entry in catalogChoices" :key="entry.id" :value="entry.id">
            {{ entry.displayName }}（{{ entry.id }}）
          </option>
        </select>
        <div class="hint" style="margin-top: 4px">
          目录只提供端点、协议与显示名；模型列表由「获取可用模型」或手动添加产生，保存后仍可逐项修改。
        </div>
      </div>

      <template v-if="mode === 'edit' || addMode === 'custom' || chosenCatalogId">
        <div class="field-row">
          <div class="field">
            <label class="label">Provider ID</label>
            <input
              v-model="draft.id"
              class="input mono"
              :disabled="mode === 'edit'"
              placeholder="例如 my-gateway"
              spellcheck="false"
            />
            <div class="hint" style="margin-top: 4px">永久标识，创建后不可修改；凭据也按它归档。</div>
          </div>
          <div class="field">
            <label class="label">显示名称</label>
            <input v-model="draft.displayName" class="input" placeholder="例如 学校网关" spellcheck="false" />
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label class="label">基础 URL</label>
            <input
              v-model="draft.baseURL"
              class="input mono"
              placeholder="https://gateway.example.com/v1"
              spellcheck="false"
            />
            <div class="hint" style="margin-top: 4px">只放行 https 与本机回环地址；末尾斜杠会被忽略。</div>
          </div>
          <div class="field">
            <label class="label">API 协议</label>
            <div class="protocol-chip">{{ protocolLabel }}</div>
          </div>
        </div>

        <div class="field">
          <label class="label">API 密钥</label>
          <div class="key-box">
            <input
              v-model="keyDraft"
              class="input mono"
              :type="showKey ? 'text' : 'password'"
              spellcheck="false"
              @input="keyRemoving = false"
            />
            <button
              v-if="keyDraft"
              class="key-toggle"
              :title="showKey ? '隐藏密钥' : '显示密钥'"
              @click="showKey = !showKey"
            >
              <EyeOff v-if="showKey" :size="15" />
              <Eye v-else :size="15" />
            </button>
          </div>
          <div v-if="keyWarning" class="hint" style="color: var(--zt-state-error); margin-top: 6px">{{ keyWarning }}</div>
          <div class="key-status" :class="{ warning: security.keyStorage === 'plain' }">{{ keyStatusText }}</div>
          <div v-if="savedMask && !keyDraft" class="key-actions">
            <button v-if="!keyRemoving" class="btn btn-ghost btn-sm" @click="stageRemoveKey">清除已保存密钥</button>
            <template v-else>
              <span class="hint">保存后将删除密钥并使用环境/无认证</span>
              <button class="btn btn-ghost btn-sm" @click="undoRemoveKey">撤销</button>
            </template>
          </div>
          <div v-else-if="savedMask" class="hint" style="margin-top: 4px">已保存的密钥只写；新输入会整项替换。</div>
        </div>

        <div class="field">
          <div class="label-row">
            <label class="label">模型目录</label>
            <button class="btn btn-ghost btn-sm" :disabled="discovery.loading" @click="openDiscovery">
              <Loader2 v-if="discovery.loading" :size="12" class="spin" />
              <RefreshCw v-else :size="12" /> 获取可用模型
            </button>
          </div>

          <div class="model-list">
            <div v-for="(model, index) in draft.models" :key="`${model.id}-${index}`" class="model-row">
              <div class="model-order">
                <button
                  class="btn btn-ghost btn-icon"
                  title="上移"
                  :disabled="index === 0"
                  @click="moveModelRow(index, -1)"
                >
                  <ArrowUp :size="13" />
                </button>
                <button
                  class="btn btn-ghost btn-icon"
                  title="下移"
                  :disabled="index === draft.models.length - 1"
                  @click="moveModelRow(index, 1)"
                >
                  <ArrowDown :size="13" />
                </button>
              </div>
              <input v-model="model.id" class="input mono model-id" placeholder="模型 ID" spellcheck="false" />
              <input v-model="model.name" class="input model-name" placeholder="显示名称（可选）" spellcheck="false" />
              <span v-if="model.input.includes('image')" class="badge badge-teal">识图</span>
              <button class="btn btn-ghost btn-sm" @click="expanded[model.id] = !expanded[model.id]">
                选项 <ChevronDown :size="12" :style="{ transform: expanded[model.id] ? 'rotate(180deg)' : '' }" />
              </button>
              <button class="btn btn-ghost btn-icon" title="删除模型" @click="removeModel(index)">
                <Trash2 :size="13" />
              </button>
              <div v-if="expanded[model.id]" class="model-options">
                <label class="mini-field">
                  上下文窗口
                  <input v-model.number="model.contextWindow" type="number" min="1" class="input" placeholder="可选" />
                </label>
                <label class="mini-field">
                  最大输出
                  <input v-model.number="model.maxTokens" type="number" min="1" class="input" placeholder="可选" />
                </label>
                <div class="mini-field">
                  输入类型
                  <div class="modality-row">
                    <label class="check">
                      <input
                        type="checkbox"
                        :checked="model.input.includes('text')"
                        @change="toggleInput(model, 'text', ($event.target as HTMLInputElement).checked)"
                      />
                      文本
                    </label>
                    <label class="check">
                      <input
                        type="checkbox"
                        :checked="model.input.includes('image')"
                        @change="toggleInput(model, 'image', ($event.target as HTMLInputElement).checked)"
                      />
                      图片
                    </label>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="!draft.models.length" class="hint">
              还没有模型：点「获取可用模型」从接口拉取，或输入模型 ID 后添加。
            </div>
          </div>

          <div class="add-model-row">
            <input
              v-model="newModelId"
              class="input mono"
              placeholder="输入模型 ID 后回车或点添加，例如 qwen-vl-max"
              spellcheck="false"
              @keydown.enter.prevent="addModel"
            />
            <button class="btn btn-sm" @click="addModel"><Plus :size="13" /> 添加模型</button>
          </div>
          <div class="hint" style="margin-top: 4px">
            题目与答案识别需要模型勾选「图片」输入；顺序即模型选择器中的展示顺序。
          </div>
        </div>

        <div v-if="discoveryOpen" class="discovery">
          <div class="discovery-head">
            <strong>可用模型</strong>
            <button class="btn btn-ghost btn-sm" @click="discoveryOpen = false">收起</button>
          </div>
          <div class="hint" style="margin-top: 2px">
            以下模型来自接口 <span class="mono">GET /models</span> 的真实返回；「识图」标记按模型 ID
            保守推断，保存后可在模型「选项」里逐项修改。
          </div>
          <div v-if="discovery.loading" class="hint"><Loader2 :size="12" class="spin" /> 正在询问端点…</div>
          <div v-else-if="discovery.error" class="hint" style="color: var(--zt-state-error)">{{ discovery.error }}</div>
          <template v-else>
            <div class="discovery-search">
              <Search :size="13" />
              <input v-model="discovery.query" class="input" placeholder="搜索模型" spellcheck="false" />
            </div>
            <div class="candidate-list">
              <label v-for="candidate in filteredCandidates" :key="candidate.id" class="candidate">
                <input
                  type="checkbox"
                  :checked="discovery.checked.includes(candidate.id)"
                  @change="toggleCandidate(candidate.id)"
                />
                <span class="mono">{{ candidate.id }}</span>
                <span v-if="candidate.input.includes('image')" class="badge badge-teal">识图</span>
              </label>
              <div v-if="!filteredCandidates.length" class="hint">没有匹配的模型。</div>
            </div>
            <div class="discovery-actions">
              <span class="hint">已选 {{ discovery.checked.length }} 个；未列出的已有模型保持不变</span>
              <button class="btn btn-sm btn-primary" @click="applyDiscovery">更新列表</button>
            </div>
          </template>
        </div>

        <div class="test-row">
          <select v-if="draft.models.length" v-model="testModelId" class="select" style="max-width: 240px">
            <option v-for="model in draft.models" :key="model.id" :value="model.id">{{ model.id }}</option>
          </select>
          <button class="btn btn-sm" :disabled="testing" @click="runTest">
            <Loader2 v-if="testing" :size="13" class="spin" />
            <RefreshCw v-else :size="13" /> 测试连接
          </button>
          <span v-if="testResult" class="test-result" :class="testResult.ok ? 'ok' : 'err'">{{ testResult.text }}</span>
        </div>

        <div v-if="showIssues && issues.length" class="issues">
          <div v-for="issue in issues" :key="issue">{{ issue }}</div>
        </div>
      </template>
    </div>

    <template #actions>
      <button v-if="mode === 'edit'" class="btn btn-danger btn-sm" style="margin-right: auto" @click="emit('delete')">
        <Trash2 :size="13" /> 删除提供商
      </button>
      <button class="btn" :disabled="saving" @click="emit('close')">取消</button>
      <button class="btn btn-primary" :disabled="saving" @click="save">
        <Loader2 v-if="saving" :size="14" class="spin" />
        保存
      </button>
    </template>
  </AppModal>
</template>

<style scoped>
.editor {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 62vh;
  overflow: auto;
  padding-right: 2px;
}
.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.mono {
  font-family: var(--zt-font-code);
  font-size: 12.5px;
}
.protocol-chip {
  padding: 8px 11px;
  border: var(--zt-hairline) solid var(--zt-border-l3);
  background: var(--zt-bg-module-platform);
  border-radius: var(--zt-radius-sm);
  font-size: 12.5px;
  color: var(--zt-label-secondary);
}
.key-box {
  position: relative;
}
.key-box .input {
  padding-right: 36px;
}
.key-toggle {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  border: 0;
  background: transparent;
  color: var(--text-3);
  padding: 4px;
  border-radius: 5px;
  display: grid;
  place-items: center;
}
.key-toggle:hover {
  background: var(--zt-interactive-bg-hover);
}
.key-status {
  margin-top: 5px;
  font-size: 12px;
  color: var(--text-3);
}
.key-status.warning {
  color: var(--warning);
}
.key-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.model-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 2px;
}
.model-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  border: var(--zt-hairline) solid var(--zt-border-l3);
  border-radius: var(--zt-radius-sm);
  background: var(--zt-bg-layer-2);
  flex-wrap: wrap;
}
.model-order {
  display: flex;
  flex-direction: column;
}
.model-id {
  flex: 1 1 180px;
  min-width: 140px;
}
.model-name {
  flex: 1 1 130px;
  min-width: 110px;
}
.model-options {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 4px 6px 2px 30px;
}
.mini-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11.5px;
  color: var(--text-3);
}
.mini-field .input {
  width: 130px;
}
.modality-row {
  display: flex;
  gap: 10px;
  padding-top: 6px;
}
.check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-2);
}
.add-model-row {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.add-model-row .input {
  flex: 1;
}
.discovery {
  margin-top: 6px;
  border: var(--zt-hairline) solid var(--zt-border-l3);
  border-radius: var(--zt-radius-md);
  background: var(--zt-bg-layer-2);
  padding: 10px 12px;
}
.discovery-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.discovery-search {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0;
  color: var(--text-3);
}
.candidate-list {
  max-height: 180px;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.candidate {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  padding: 2px 0;
}
.discovery-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 8px;
}
.test-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 4px;
  flex-wrap: wrap;
}
.test-result {
  font-size: 12px;
  line-height: 1.5;
}
.test-result.ok {
  color: var(--success);
}
.test-result.err {
  color: var(--zt-state-error);
}
.issues {
  margin-top: 6px;
  font-size: 12px;
  color: var(--zt-state-warn-label);
  line-height: 1.6;
}
.spin {
  animation: spin 0.8s linear infinite;
}
</style>
