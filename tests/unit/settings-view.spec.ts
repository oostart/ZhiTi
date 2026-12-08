import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const hoisted = vi.hoisted(() => ({
  state: {
    settings: { ai: null as unknown },
    papers: [{ id: 1 }],
    questions: [{ id: 1 }, { id: 2 }],
    knowledge: [{ id: 1 }, { id: 2 }, { id: 3 }]
  },
  ui: { view: 'settings' as string, helpOpen: false },
  dbInfo: {
    dataDir: 'C:/zhiti-data',
    schemaVersion: 3,
    counts: { papers: 1, questions: 2, knowledge: 3 },
    size: { db: 1024, media: 2048, files: 4096, total: 7168 }
  }
}))

vi.mock('../../src/store', () => ({
  state: hoisted.state,
  ui: hoisted.ui,
  reloadStore: vi.fn(async () => {}),
  security: { keyStorage: 'none' },
  aiCredentialMask: () => null,
  aiKeyFor: () => '',
  aiModelLabel: () => '选择模型',
  aiRoute: () => null,
  saveAiProvider: vi.fn(async () => {}),
  removeAiProvider: vi.fn(async () => {}),
  selectAiModel: vi.fn(async () => {}),
  saveAiTemperature: vi.fn(async () => {})
}))

vi.mock('../../src/services/repository', () => ({
  repository: { mediaGc: vi.fn(async () => ({ removed: 0, bytes: 0 })), clearLibrary: vi.fn(async () => {}) }
}))

vi.mock('../../src/utils/storage', () => ({
  getDbInfo: vi.fn(async () => hoisted.dbInfo),
  getStorageState: vi.fn(async () => ({ dataDir: 'C:/zhiti-data' })),
  changeDataDir: vi.fn(),
  backupData: vi.fn(),
  openDataDir: vi.fn()
}))

vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }))

import SettingsView from '../../src/views/SettingsView.vue'
import { normalizeAiSettings } from '../../src/ai'

function mountSettings() {
  hoisted.state.settings = { ai: normalizeAiSettings(undefined) }
  return mount(SettingsView, { global: { stubs: { teleport: true } } })
}

describe('设置页分栏布局', () => {
  it('默认显示模型分区，左侧提供三个导航项', () => {
    const wrapper = mountSettings()
    const railLabels = wrapper.findAll('.rail-item').map((item) => item.text())
    expect(railLabels).toEqual(['模型', '本地数据', '关于'])
    expect(wrapper.findAll('.rail-item')[0].classes()).toContain('active')
    expect(wrapper.text()).toContain('默认模型')
    expect(wrapper.text()).toContain('添加模型提供商')
    expect(wrapper.text()).toContain('还没有配置任何模型提供商')
  })

  it('切换到本地数据分区', async () => {
    const wrapper = mountSettings()
    await wrapper.findAll('.rail-item')[1].trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('数据存放目录')
    expect(wrapper.text()).toContain('C:/zhiti-data')
    expect(wrapper.text()).not.toContain('添加模型提供商')
  })

  it('切换到关于分区并显示版本信息', async () => {
    const wrapper = mountSettings()
    await wrapper.findAll('.rail-item')[2].trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('应用标识')
    expect(wrapper.text()).toContain('com.studysi.zhiti')
    expect(wrapper.text()).toContain('模型配置提示')
  })
})
