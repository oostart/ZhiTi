import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const hoisted = vi.hoisted(() => ({
  state: { settings: { ai: null as unknown } },
  security: { keyStorage: 'none' }
}))

vi.mock('../../src/store', () => ({
  state: hoisted.state,
  security: hoisted.security,
  aiCredentialMask: () => null,
  aiKeyFor: () => '',
  aiModelLabel: () => '选择模型',
  aiRoute: () => null,
  saveAiProvider: vi.fn(async () => {}),
  removeAiProvider: vi.fn(async () => {}),
  selectAiModel: vi.fn(async () => {}),
  saveAiTemperature: vi.fn(async () => {})
}))

import AiModelsSection from '../../src/components/settings/AiModelsSection.vue'
import { normalizeAiSettings } from '../../src/ai'

function mountSection() {
  hoisted.state.settings = { ai: normalizeAiSettings(undefined) }
  return mount(AiModelsSection, { global: { stubs: { teleport: true } } })
}

async function openAddDialog(wrapper: ReturnType<typeof mountSection>) {
  const addButton = wrapper.findAll('button').find((button) => button.text().includes('添加模型提供商'))
  expect(addButton).toBeTruthy()
  await addButton!.trigger('click')
}

describe('设置页模型区', () => {
  it('默认不预置任何提供商与模型', () => {
    const wrapper = mountSection()
    expect(wrapper.text()).toContain('默认模型')
    expect(wrapper.text()).toContain('还没有配置任何模型提供商')
    expect(wrapper.text()).toContain('添加模型提供商')
    expect(wrapper.text()).not.toContain('DeepSeek')
    expect(wrapper.findAll('input.model-id').length).toBe(0)
    expect(wrapper.findAll('select').length).toBe(1)
  })

  it('从内置目录添加服务商只带入端点，模型目录保持为空', async () => {
    const wrapper = mountSection()
    await openAddDialog(wrapper)

    expect(wrapper.text()).toContain('添加方式')
    const selects = wrapper.findAll('select')
    expect(selects.length).toBe(2)
    await selects[1].setValue('qwen')
    await selects[1].trigger('change')

    expect(wrapper.text()).toContain('基础 URL')
    // 模型目录为空：不展示任何前端预设模型
    expect(wrapper.findAll('input.model-id').length).toBe(0)
    const values = wrapper.findAll('input').map((input) => (input.element as HTMLInputElement).value)
    expect(values).toContain('https://dashscope.aliyuncs.com/compatible-mode/v1')

    // 0 模型不可保存
    const saveButton = wrapper.findAll('button').find((button) => button.text() === '保存')
    await saveButton!.trigger('click')
    expect(wrapper.text()).toContain('至少添加一个模型')

    // 手动添加模型后才进入模型目录
    const addInput = wrapper
      .findAll('input')
      .find((input) => (input.attributes('placeholder') ?? '').includes('输入模型 ID'))
    expect(addInput).toBeTruthy()
    await addInput!.setValue('qwen3.8-max')
    const addModelButton = wrapper.findAll('button').find((button) => button.text() === '添加模型')
    await addModelButton!.trigger('click')
    const modelIds = wrapper.findAll('input.model-id').map((input) => (input.element as HTMLInputElement).value)
    expect(modelIds).toEqual(['qwen3.8-max'])
  })

  it('API 密钥输入框不显示占位说明文字', async () => {
    const wrapper = mountSection()
    await openAddDialog(wrapper)
    const selects = wrapper.findAll('select')
    await selects[1].setValue('qwen')
    await selects[1].trigger('change')
    const keyInput = wrapper.findAll('input').find((input) => input.attributes('type') === 'password')
    expect(keyInput).toBeTruthy()
    expect(keyInput!.attributes('placeholder')).toBeUndefined()
  })
})
