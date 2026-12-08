<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Archive, Database, Eraser, FolderOpen, Info, Loader2, Sparkles, Trash2 } from 'lucide-vue-next'
import { open } from '@tauri-apps/plugin-dialog'
import AppModal from '../components/AppModal.vue'
import AiModelsSection from '../components/settings/AiModelsSection.vue'
import { reloadStore, state, ui } from '../store'
import { repository } from '../services/repository'
import { backupData, changeDataDir, getDbInfo, getStorageState, openDataDir, type DbInfo } from '../utils/storage'
import { toast } from '../composables/toast'
import { APP_VERSION } from '../constants'

/** 设置页分区：左侧导航切换，右侧内容整宽显示。 */
type SectionKey = 'models' | 'data' | 'about'

const sections: { key: SectionKey; label: string; icon: typeof Sparkles }[] = [
  { key: 'models', label: '模型', icon: Sparkles },
  { key: 'data', label: '本地数据', icon: Database },
  { key: 'about', label: '关于', icon: Info }
]

const active = ref<SectionKey>('models')

const dataDir = ref('')
const dbInfo = ref<DbInfo | null>(null)
const pendingDir = ref('')
const applyingDir = ref(false)
const backingUp = ref(false)
const cleaning = ref(false)
const confirmClear = ref(false)

async function loadStorageInfo() {
  try {
    const info = await getDbInfo()
    dataDir.value = info.dataDir
    dbInfo.value = info
  } catch {
    try {
      dataDir.value = (await getStorageState()).dataDir
    } catch (error) {
      toast('读取数据目录失败：' + ((error as Error).message || '未知错误'), 'error', 4200)
    }
  }
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`
}

async function backupAll(): Promise<void> {
  const dir = await open({ directory: true, multiple: false, defaultPath: dataDir.value })
  if (typeof dir !== 'string') return
  backingUp.value = true
  try {
    const target = await backupData(dir)
    toast('备份完成：' + target, 'success', 6000)
  } catch (error) {
    toast('备份失败：' + ((error as Error).message || '未知错误'), 'error', 5200)
  } finally {
    backingUp.value = false
  }
}

async function cleanMedia(): Promise<void> {
  cleaning.value = true
  try {
    const result = await repository.mediaGc()
    toast(
      result.removed
        ? `已清理 ${result.removed} 张无引用图片，释放 ${formatBytes(result.bytes)}`
        : '没有需要清理的无引用图片',
      'success',
      3600
    )
    await loadStorageInfo()
  } catch (error) {
    toast('清理失败：' + ((error as Error).message || '未知错误'), 'error', 5200)
  } finally {
    cleaning.value = false
  }
}

async function openStorageDir() {
  try {
    await openDataDir()
  } catch (error) {
    toast('打开目录失败：' + ((error as Error).message || '未知错误'), 'error', 4200)
  }
}

async function pickStorageDir() {
  const dir = await open({ directory: true, multiple: false, defaultPath: dataDir.value })
  if (typeof dir === 'string' && dir !== dataDir.value) pendingDir.value = dir
}

async function applyDirChange() {
  if (!pendingDir.value) return
  applyingDir.value = true
  try {
    const info = await changeDataDir(pendingDir.value)
    dataDir.value = info.dataDir
    pendingDir.value = ''
    await reloadStore()
    await loadStorageInfo()
    toast('数据目录已切换到：' + info.dataDir, 'success', 4200)
  } catch (error) {
    toast('切换数据目录失败：' + ((error as Error).message || '未知错误'), 'error', 5200)
  } finally {
    applyingDir.value = false
  }
}

async function clearAllData() {
  await repository.clearLibrary()
  await reloadStore()
  ui.view = 'import'
  confirmClear.value = false
  await loadStorageInfo()
  toast('题库数据已清空，模型设置已保留', 'success', 3000)
}

onMounted(() => {
  void loadStorageInfo()
})
</script>

<template>
  <div class="view">
    <div class="workspace settings-page">
      <div class="settings-layout">
        <aside class="settings-rail">
          <div class="rail-heading">设置</div>
          <button
            v-for="section in sections"
            :key="section.key"
            class="rail-item"
            :class="{ active: active === section.key }"
            @click="active = section.key"
          >
            <component :is="section.icon" :size="16" />
            <span>{{ section.label }}</span>
          </button>
          <div class="rail-footer">
            <span class="hint">知题 v{{ APP_VERSION }}</span>
          </div>
        </aside>

        <main class="settings-content">
          <AiModelsSection v-if="active === 'models'" />

          <div v-else-if="active === 'data'" class="card card-pad">
            <div class="section-title"><Database :size="16" style="color: var(--accent)" /> 本地数据</div>
            <div class="stat-grid">
              <div class="stat">
                <div class="stat-value">{{ state.papers.length }}</div>
                <div class="stat-label">份试卷</div>
              </div>
              <div class="stat">
                <div class="stat-value">{{ state.questions.length }}</div>
                <div class="stat-label">道题目</div>
              </div>
              <div class="stat">
                <div class="stat-value">{{ state.knowledge.length }}</div>
                <div class="stat-label">个知识点</div>
              </div>
            </div>
            <div v-if="dbInfo" class="data-size-line">
              数据库 {{ formatBytes(dbInfo.size.db) }} · 图片 {{ formatBytes(dbInfo.size.media) }} · 原始试卷
              {{ formatBytes(dbInfo.size.files) }}
            </div>
            <div class="hint" style="margin-top: 10px">
              所有数据保存在本地文件夹中，不上传云端。备份或迁移时直接复制该目录即可。
            </div>
            <div class="divider" />
            <div class="row-between">
              <div>
                <div class="row-title">数据存放目录</div>
                <div class="hint" style="margin-top: 2px">题库、原始试卷文件与设置都保存在这里</div>
              </div>
              <div class="row-actions">
                <button class="btn btn-sm" @click="openStorageDir"><FolderOpen :size="13" /> 打开目录</button>
                <button class="btn btn-sm" @click="pickStorageDir">更改位置</button>
              </div>
            </div>
            <div class="dir-box">{{ dataDir || '—' }}</div>
            <div class="data-actions">
              <button class="btn btn-sm" :disabled="backingUp" @click="backupAll">
                <Loader2 v-if="backingUp" :size="13" class="spin" />
                <Archive v-else :size="13" />
                导出备份
              </button>
              <button class="btn btn-sm" :disabled="cleaning" @click="cleanMedia">
                <Loader2 v-if="cleaning" :size="13" class="spin" />
                <Eraser v-else :size="13" />
                清理无用图片
              </button>
            </div>
            <div class="divider" />
            <div class="row-between">
              <div>
                <div class="row-title">清空题库数据</div>
                <div class="hint" style="margin-top: 2px">删除全部试卷，题目和知识点（谨慎使用）</div>
              </div>
              <button
                class="btn btn-danger btn-sm"
                :disabled="!state.questions.length && !state.papers.length && !state.knowledge.length"
                @click="confirmClear = true"
              >
                <Trash2 :size="13" /> 清空
              </button>
            </div>
          </div>

          <template v-else>
            <div class="card card-pad">
              <div class="section-title"><Info :size="16" style="color: var(--accent)" /> 关于</div>
              <div class="about-row">
                <span>版本</span><strong>{{ APP_VERSION }}</strong>
              </div>
              <div class="about-row">
                <span>数据格式</span><strong>v{{ dbInfo?.schemaVersion ?? '—' }}</strong>
              </div>
              <div class="about-row"><span>应用标识</span><strong>com.studysi.zhiti</strong></div>
              <div class="about-row"><span>模型接入</span><strong>OpenAI 兼容协议</strong></div>
              <button class="btn btn-sm" style="margin-top: 12px" @click="ui.helpOpen = true">查看快捷键</button>
            </div>

            <div class="card card-pad" style="margin-top: 16px">
              <div class="section-title"><Sparkles :size="16" style="color: var(--accent)" /> 模型配置提示</div>
              <ul class="tips">
                <li>识别题目、答案与图形需要模型勾选「图片」输入；纯文本模型只适合知识点与题目理解。</li>
                <li>内置目录只提供端点与协议；模型目录初始为空，需「获取可用模型」或手动添加。</li>
                <li>「获取可用模型」会实时询问服务商接口，列表以账号实际可用模型为准。</li>
                <li>密钥保存在系统凭据管理器；设置里只保留引用，删除服务商时会一并删除它的密钥。</li>
              </ul>
            </div>
          </template>
        </main>
      </div>
    </div>

    <AppModal v-if="pendingDir" title="更改数据存放位置？" @close="pendingDir = ''">
      <template #description>切换后会重新加载该目录中的题库数据。</template>
      <div class="hint" style="line-height: 1.8">
        新目录：<strong style="word-break: break-all">{{ pendingDir }}</strong
        ><br />
        若新目录为空，当前题库与设置会复制过去；若已有知题数据，则切换并加载该目录，原目录数据保留。
      </div>
      <template #actions>
        <button class="btn" :disabled="applyingDir" @click="pendingDir = ''">取消</button>
        <button class="btn btn-primary" :disabled="applyingDir" @click="applyDirChange">
          <Loader2 v-if="applyingDir" :size="14" class="spin" />
          {{ applyingDir ? '正在切换…' : '确认切换' }}
        </button>
      </template>
    </AppModal>

    <AppModal v-if="confirmClear" title="清空全部题库数据？" @close="confirmClear = false">
      <template #description>此操作不可撤销，请确认已备份需要的题目和知识点。</template>
      <div class="hint">
        将删除 {{ state.papers.length }} 份试卷、{{ state.questions.length }} 道题目、{{ state.knowledge.length }}
        个知识点及原始试卷文件缓存，模型设置会保留。
      </div>
      <template #actions>
        <button class="btn" @click="confirmClear = false">取消</button>
        <button class="btn btn-danger" @click="clearAllData"><Trash2 :size="14" /> 确认清空</button>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
.settings-page {
  overflow: auto;
}
.settings-layout {
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  gap: 20px;
  /* 左对齐贴住工作区边距；只在超宽窗口下收一收内容宽度，表单不会拉得过长 */
  max-width: 1320px;
  align-items: start;
}

/* ---------- 左侧分区导航 ---------- */
.settings-rail {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 8px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #fff;
  min-height: 260px;
}
.rail-heading {
  padding: 2px 10px 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.4px;
  color: var(--text-3);
}
.rail-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-2);
  font-size: 13px;
  text-align: left;
  transition:
    background 0.15s,
    color 0.15s;
}
.rail-item:hover {
  background: var(--surface-2);
}
.rail-item.active {
  background: var(--accent-soft);
  color: var(--accent-dark);
  font-weight: 600;
}
.rail-footer {
  margin-top: auto;
  padding: 12px 10px 2px;
  border-top: 1px dashed var(--border);
}

/* ---------- 右侧内容 ---------- */
.settings-content {
  min-width: 0;
}
.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.row-title {
  font-size: 12.5px;
  font-weight: 600;
}
.row-actions {
  display: flex;
  gap: 6px;
}
.data-size-line {
  margin-top: 8px;
  font-size: 11.5px;
  color: var(--text-3);
}
.data-actions {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  flex-wrap: wrap;
}
.about-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 0;
  font-size: 12.5px;
  color: var(--text-3);
  border-bottom: 1px dashed var(--border);
}
.about-row strong {
  color: var(--text);
  font-weight: 550;
}
.dir-box {
  margin-top: 8px;
  padding: 9px 11px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  border-radius: 8px;
  font-family: ui-monospace, monospace;
  font-size: 11.5px;
  color: var(--text-2);
  line-height: 1.6;
  word-break: break-all;
}
.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.stat {
  background: #f8f9fd;
  border: 1px solid #eef0f6;
  border-radius: 9px;
  padding: 10px;
  text-align: center;
}
.stat-value {
  font-size: 18px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: -0.3px;
}
.stat-label {
  font-size: 11px;
  color: var(--text-3);
  margin-top: 2px;
}
.tips {
  margin: 10px 0 0;
  padding-left: 18px;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.9;
}
.spin {
  animation: spin 0.8s linear infinite;
}

/* 窄窗口：导航折叠为顶部横向标签，内容占满 */
@media (max-width: 900px) {
  .settings-layout {
    grid-template-columns: 1fr;
  }
  .settings-rail {
    position: static;
    flex-direction: row;
    min-height: 0;
    padding: 6px;
    overflow-x: auto;
  }
  .rail-heading,
  .rail-footer {
    display: none;
  }
  .rail-item {
    flex-shrink: 0;
  }
}
</style>
