import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '../../src/App.vue'
import { router } from '../../src/router'
import { repository } from '../../src/services/repository'
import type { Paper } from '../../src/types'

vi.mock('../../src/services/repository', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/services/repository')>()
  const { createFakeRepository } = await import('../helpers/fakeRepository')
  return { ...original, repository: createFakeRepository() }
})
vi.mock('../../src/utils/storage', () => ({ getStorageState: async () => ({ configured: true }) }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))
vi.mock('../../src/ai/credentials', () => ({ readCredentials: async () => ({}) }))

it('启动后仍能找到旧 Word 试卷，确认删除后才移除记录', async () => {
  await repository.setSetting('onboarding.done', true)
  await repository.savePaper({
    id: 0,
    title: '历史试卷',
    year: 2025,
    grade: '初三',
    subject: '数学',
    created_at: '2025-02-03T10:00:00',
    page_count: 2,
    source_type: 'docx' as Paper['source_type']
  })
  const routes = createRouter({ history: createMemoryHistory(), routes: router.options.routes })
  await routes.push('/')
  const wrapper = mount(App, {
    global: {
      plugins: [createPinia(), routes],
      stubs: { teleport: true, SettingsDialog: true, CommandPalette: true, AiModelPicker: true, ImportDialog: true }
    }
  })
  try {
    await flushPromises()
    expect(wrapper.get('.paper-type').text()).toBe('Word')
    expect(wrapper.get('.paper-stats').text()).toContain('2025-02-03')
    await wrapper.get('[title="删除试卷"]').trigger('click')
    expect(await repository.papers()).toHaveLength(1)
    await wrapper.get('.modal-actions .btn-danger').trigger('click')
    await flushPromises()
    expect(await repository.papers()).toHaveLength(0)
    expect(wrapper.find('.paper-card').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})
