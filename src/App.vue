<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { Download, FilePlus2, Library, Search, Settings } from 'lucide-vue-next'
import ToastHost from './components/ToastHost.vue'
import CommandPalette from './components/CommandPalette.vue'
import JobCenter from './components/JobCenter.vue'
import ShortcutsDialog from './components/ShortcutsDialog.vue'
import AutoSegmentDialog from './components/AutoSegmentDialog.vue'
import { initStore, PENDING_ANSWER_FLAG, state, ui, type ViewKey } from './store'
import { changeDataDir, getStorageState, migrateData } from './utils/storage'
import { toast } from './composables/toast'
import { subjectName } from './utils/label'
import logoUrl from './assets/logo.png'

const route = useRoute()
const router = useRouter()
const bootError = ref('')
const bootStatus = ref('正在加载本地题库…')

const navItems: { path: string; label: string; icon: typeof FilePlus2 }[] = [
  { path: '/papers', label: '试卷库', icon: FilePlus2 },
  { path: '/library', label: '题库', icon: Library },
  { path: '/export', label: '导出', icon: Download }
]

const activePaper = computed(() => state.papers.find((paper) => paper.id === ui.activePaperId))

const topbar = computed<{ title: string; subtitle: string }>(() => {
  const path = route.path
  if (path.startsWith('/papers/')) {
    return {
      title: activePaper.value?.title || '题目切割',
      subtitle: activePaper.value
        ? `${subjectName(activePaper.value.subject)} · ${activePaper.value.grade} · 共 ${activePaper.value.page_count} 页 · 已切割 ${state.questions.filter((q) => q.paper_id === activePaper.value!.id).length} 题`
        : '请先导入一份 PDF 或 Word 试卷'
    }
  }
  if (path === '/library') {
    return {
      title: '题库',
      subtitle: `共 ${state.questions.length} 道题 · 来自 ${state.papers.length} 份试卷 · 覆盖 ${new Set(state.questions.flatMap((q) => q.knowledge)).size} 个知识点`
    }
  }
  if (path === '/export') {
    return {
      title: '导出',
      subtitle: ui.exportIds.length ? `已选择 ${ui.exportIds.length} 道题` : '勾选需要导出的题目，选择排版格式'
    }
  }
  if (path === '/settings') {
    return { title: '设置', subtitle: '配置 AI 接口与本地数据' }
  }
  return { title: '试卷库', subtitle: `共 ${state.papers.length} 份试卷 · 导入试卷后即可开始切割` }
})

function isActive(path: string): boolean {
  if (path === '/papers') return route.path === '/papers' || route.path.startsWith('/papers/')
  return route.path === path
}

function go(path: string): void {
  void router.push(path)
}

function badgeFor(path: string): number | string | null {
  if (path === '/library') return state.questions.length || null
  if (path === '/papers') return state.papers.length || null
  if (path === '/export') return ui.exportIds.length || null
  return null
}

function viewTarget(view: ViewKey): string {
  switch (view) {
    case 'import':
      return '/papers'
    case 'bank':
      return '/library'
    case 'cut':
      return ui.activePaperId ? `/papers/${ui.activePaperId}/cut` : '/papers'
    case 'export':
      return '/export'
    case 'settings':
      return '/settings'
  }
}

function syncFromRoute(path: string): void {
  if (path === '/papers' || path === '/') {
    ui.view = 'import'
    return
  }
  if (path === '/library') {
    ui.view = 'bank'
    return
  }
  if (path === '/export') {
    ui.view = 'export'
    return
  }
  if (path === '/settings') {
    ui.view = 'settings'
    return
  }
  const match = /^\/papers\/(\d+)\/cut$/.exec(path)
  if (match) {
    ui.view = 'cut'
    const id = Number(match[1])
    if (id && ui.activePaperId !== id) ui.activePaperId = id
  }
}

watch(() => route.path, syncFromRoute, { immediate: true })

// 兼容仍在直接修改 ui.view 的旧页面：把视图切换同步成真实路由。
watch(
  () => ui.view,
  (view) => {
    const target = viewTarget(view)
    if (route.path !== target) void router.push(target)
  }
)

watch(
  () => ui.activePaperId,
  (id) => {
    if (ui.view !== 'cut') return
    const target = id ? `/papers/${id}/cut` : '/papers'
    if (route.path !== target) void router.push(target)
  }
)

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element) return false
  return (
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.tagName === 'SELECT' ||
    element.isContentEditable
  )
}

function onKeydown(event: KeyboardEvent): void {
  const modifier = event.ctrlKey || event.metaKey
  if (modifier && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    ui.paletteOpen = !ui.paletteOpen
    return
  }
  if (event.key === 'Escape') {
    if (ui.paletteOpen) {
      ui.paletteOpen = false
      return
    }
    if (ui.helpOpen) {
      ui.helpOpen = false
      return
    }
  }
  if (event.key === '?' && !isTypingTarget(event.target)) {
    event.preventDefault()
    ui.helpOpen = true
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  try {
    let storage = await getStorageState()
    // 首次启动不再弹窗询问，直接以默认目录作为数据目录（静默写入配置，便于后续在设置中切换时迁移数据）
    if (!storage.configured) storage = await changeDataDir(storage.defaultDir)
    if (storage.needsMigration) {
      bootStatus.value = '正在升级数据格式，请勿关闭应用…'
      const report = await migrateData()
      if (report.migrated && report.papers + report.questions > 0) {
        const skipped = report.skipped.length ? `，${report.skipped.length} 条记录已跳过` : ''
        toast(
          `数据格式已升级：${report.papers} 份试卷、${report.questions} 道题、${report.media} 张图片${skipped}`,
          report.skipped.length ? 'warning' : 'success',
          6000
        )
      }
      bootStatus.value = '正在加载本地题库…'
    }
    await initStore()
    if (!ui.activePaperId) ui.activePaperId = state.papers[0]?.id ?? null
    if (sessionStorage.getItem(PENDING_ANSWER_FLAG) && !ui.pendingAnswers.length) {
      sessionStorage.removeItem(PENDING_ANSWER_FLAG)
      toast('答案区域信息已丢失（页面刷新或数据重置），请回到「题目切割」重新框选', 'warning', 6000)
    }
    if (route.path === '/') void router.replace('/papers')
  } catch (error) {
    bootError.value = (error as Error).message || '数据库初始化失败'
    toast('本地数据库初始化失败：' + bootError.value, 'error')
  }
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div v-if="!state.ready" class="boot-screen">
    <img class="brand-mark" :src="logoUrl" alt="知题" style="width: 46px; height: 46px" />
    <div>
      <div style="font-size: 16px; font-weight: 650">知题 · AI 智能题库</div>
      <div class="hint" style="margin-top: 4px">{{ bootError || bootStatus }}</div>
    </div>
  </div>

  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="sidebar-brand">
        <img class="brand-mark" :src="logoUrl" alt="知题" style="width: 30px; height: 30px" />
        <div>
          <div class="brand-name">知题</div>
          <div class="brand-sub">AI 智能题库</div>
        </div>
      </div>

      <div class="nav-section-label">工作台</div>
      <nav>
        <button
          v-for="item in navItems"
          :key="item.path"
          class="nav-item"
          :class="{ active: isActive(item.path) }"
          @click="go(item.path)"
        >
          <component :is="item.icon" :size="17" />
          <span>{{ item.label }}</span>
          <span v-if="badgeFor(item.path)" class="nav-badge">{{ badgeFor(item.path) }}</span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <button class="nav-item" :class="{ active: route.path === '/settings' }" @click="go('/settings')">
          <Settings :size="17" />
          <span>设置</span>
        </button>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <div class="topbar-main">
          <div class="topbar-title">{{ topbar.title }}</div>
          <div class="topbar-sub">{{ topbar.subtitle }}</div>
        </div>
        <div class="topbar-actions">
          <button class="btn btn-ghost btn-sm" title="搜索与跳转（Ctrl+K）" @click="ui.paletteOpen = true">
            <Search :size="14" />
            <span>搜索</span>
            <span class="kbd">Ctrl K</span>
          </button>
          <JobCenter />
          <button v-if="route.path !== '/papers'" class="btn btn-ghost btn-sm" @click="go('/papers?import=1')">
            <FilePlus2 :size="14" /> 导入新试卷
          </button>
          <button v-if="route.path === '/settings'" class="btn btn-ghost btn-sm" @click="go('/library')">
            <Library :size="14" /> 返回题库
          </button>
        </div>
      </header>

      <RouterView />
    </div>
  </div>

  <CommandPalette />
  <ShortcutsDialog />
  <AutoSegmentDialog />
  <ToastHost />
</template>

<style scoped>
.boot-screen {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: var(--text-2);
}
.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 2px 8px 14px;
}
.brand-name {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.2;
}
.brand-sub {
  font-size: 10.5px;
  color: var(--text-3);
  margin-top: 1px;
}
.topbar-main {
  min-width: 0;
}
</style>
