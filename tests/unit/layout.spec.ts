import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiRoute, ContentDoc } from '../../src/types'

const { chatMock } = vi.hoisted(() => ({ chatMock: vi.fn() }))

vi.mock('../../src/ai/client', () => ({ chat: chatMock }))
vi.mock('../../src/utils/image', () => ({
  loadImage: vi.fn(async () => ({ naturalWidth: 800, naturalHeight: 600 }) as HTMLImageElement)
}))

import {
  docToPlainText,
  hasContentDoc,
  recognizeAnswerLayout,
  recognizeQuestionLayout,
  summarizeContent
} from '../../src/utils/layout'

const ai: AiRoute = {
  provider: 'deepseek',
  displayName: 'DeepSeek',
  api: 'openai-completions',
  baseURL: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  input: ['text', 'image'],
  apiKey: 'sk-test',
  temperature: 0
}

const IMAGE = 'data:image/jpeg;base64,AAAA'

function reply(payload: unknown, prefix = ''): void {
  chatMock.mockResolvedValueOnce(`${prefix}\`\`\`json\n${JSON.stringify(payload)}\n\`\`\``)
}

beforeEach(() => {
  chatMock.mockReset()
})

describe('recognizeQuestionLayout', () => {
  it('把视觉模型返回的块转换成结构化题目文档', async () => {
    reply({
      blocks: [
        {
          type: 'line',
          runs: [
            { type: 'text', text: '10. 已知 ' },
            { type: 'math', latex: 'f(x)=x^2' }
          ],
          align: 'left',
          indent: 1,
          size: 'large',
          gapBefore: 2
        },
        { type: 'line', runs: [{ type: 'text', text: '（A）1    （B）2' }] },
        { type: 'math', latex: 'd=\\sqrt{1-S}', align: 'center', gapBefore: 1 },
        { type: 'image', bbox: [0.1, 0.2, 0.4, 0.3], width: 0.45, align: 'center' }
      ]
    })

    const result = await recognizeQuestionLayout(ai, IMAGE)
    const blocks = result.content.content ?? []

    expect(blocks).toHaveLength(4)
    expect(blocks[0].type).toBe('paragraph')
    expect(blocks[0].attrs).toMatchObject({ align: 'left', indent: 1, size: 'large', gapBefore: 2 })
    expect(blocks[0].content?.[1]).toEqual({ type: 'mathInline', attrs: { latex: 'f(x)=x^2' } })
    expect(blocks[1].attrs?.gapBefore).toBe(0)
    expect(blocks[2]).toMatchObject({
      type: 'mathBlock',
      attrs: { latex: 'd=\\sqrt{1-S}', display: true, align: 'center', gapBefore: 1 }
    })
    expect(blocks[3].type).toBe('figure')
    expect(blocks[3].attrs?.src).toMatch(/^data:image\//)
    expect(blocks[3].attrs?.bbox).toEqual([0.1, 0.2, 0.4, 0.3])
    expect(blocks[3].attrs?.width).toBe(0.45)
    expect(result.mathCount).toBe(2)
    expect(result.figureCount).toBe(1)
    expect(result.text).toContain('10. 已知')
    expect(result.text).toContain('$f(x)=x^2$')
    expect(result.text).toContain('[图片]')
  })

  it('兼容带前后说明文字与代码围栏的 JSON', async () => {
    chatMock.mockResolvedValueOnce(
      `识别结果如下：\n\`\`\`json\n${JSON.stringify({
        blocks: [{ type: 'line', runs: [{ type: 'text', text: '题干' }] }]
      })}\n\`\`\`\n以上。`
    )
    const result = await recognizeQuestionLayout(ai, IMAGE)
    expect(result.text).toBe('题干')
  })

  it('兼容 content 字段与纯文本块', async () => {
    reply({ content: ['第一行', { text: '第二行' }] })
    const result = await recognizeQuestionLayout(ai, IMAGE)
    expect(result.content.content?.map((node) => node.content?.[0]?.text)).toEqual(['第一行', '第二行'])
  })

  it('模型把多行合并成一段时按换行拆行', async () => {
    reply({ blocks: [{ type: 'line', runs: [{ type: 'text', text: '第一行\n第二行' }], gapBefore: 2 }] })
    const result = await recognizeQuestionLayout(ai, IMAGE)
    const blocks = result.content.content ?? []
    expect(blocks).toHaveLength(2)
    expect(blocks[0].attrs?.gapBefore).toBe(2)
    expect(blocks[1].attrs?.gapBefore).toBe(0)
  })

  it('非法图形坐标降级为占位并给出 warning', async () => {
    reply({
      blocks: [
        { type: 'line', runs: [{ type: 'text', text: '如图所示' }] },
        { type: 'image', bbox: [1.2, 0.1, 0.3, 0.2], width: 0.3 }
      ]
    })
    const result = await recognizeQuestionLayout(ai, IMAGE)
    const figure = result.content.content?.[1]
    expect(figure?.attrs?.src).toBe('')
    expect(figure?.attrs?.unresolved).toBe(true)
    expect(result.unresolved).toBe(1)
    expect(result.warnings.join('；')).toContain('图形区域未定位')
  })

  it('可疑公式会记录 warning 但不中断识别', async () => {
    reply({
      blocks: [
        { type: 'line', runs: [{ type: 'text', text: '题目' }] },
        { type: 'math', latex: '\\frac{1}{' }
      ]
    })
    const result = await recognizeQuestionLayout(ai, IMAGE)
    expect(result.content.content).toHaveLength(2)
    expect(result.warnings.some((item) => item.includes('公式语法可疑'))).toBe(true)
  })

  it('模型没有返回可用块时抛出可读错误', async () => {
    reply({ blocks: [] })
    await expect(recognizeQuestionLayout(ai, IMAGE)).rejects.toThrow('模型未返回可用的题目内容')
  })

  it('返回内容不是 JSON 时抛出可读错误', async () => {
    chatMock.mockResolvedValueOnce('抱歉，我无法识别这张图片。')
    await expect(recognizeQuestionLayout(ai, IMAGE)).rejects.toThrow('识别结果不是有效 JSON')
  })

  it('调用时使用配置的单一模型（对话与识图共用）', async () => {
    reply({ blocks: [{ type: 'line', runs: [{ type: 'text', text: '题干' }] }] })
    await recognizeQuestionLayout({ ...ai, model: 'qwen-vl-max' }, IMAGE)
    expect(chatMock).toHaveBeenCalledWith(
      { ...ai, model: 'qwen-vl-max' },
      expect.any(Array),
      expect.objectContaining({ temperature: 0 })
    )
  })
})

describe('recognizeAnswerLayout', () => {
  it('去掉答案标签并保留文字/图片块顺序', async () => {
    reply({
      blocks: [
        { type: 'line', runs: [{ type: 'text', text: '答案：解：由牛顿第二定律' }] },
        { type: 'image', bbox: [0.2, 0.3, 0.4, 0.2], width: 0.4, align: 'center' },
        {
          type: 'line',
          runs: [
            { type: 'text', text: '得 ' },
            { type: 'math', latex: 'F=ma' }
          ]
        }
      ]
    })

    const result = await recognizeAnswerLayout(ai, IMAGE)
    expect(result.blocks).toHaveLength(3)
    expect(result.blocks[0]).toEqual({ type: 'text', text: '解：由牛顿第二定律' })
    expect(result.blocks[1]).toMatchObject({ type: 'image', bbox: [0.2, 0.3, 0.4, 0.2], width: 0.4 })
    expect(result.blocks[2]).toEqual({ type: 'text', text: '得 $F=ma$' })
    expect(result.figureCount).toBe(1)
    expect(result.text).toContain('[图片]')
  })

  it('没有任何有效内容时抛出可读错误', async () => {
    reply({ blocks: [{ type: 'image', bbox: null }] })
    await expect(recognizeAnswerLayout(ai, IMAGE)).rejects.toThrow('未识别到答案内容')
  })
})

describe('docToPlainText', () => {
  it('把结构化文档压平成带 LaTeX 定界符的纯文本', () => {
    const doc: ContentDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '已知 ' },
            { type: 'mathInline', attrs: { latex: 'x^2' } },
            { type: 'text', text: ' 求值' }
          ]
        },
        { type: 'mathBlock', attrs: { latex: 'y=2x' } },
        { type: 'figure', attrs: { src: 'data:image/jpeg;base64,AAAA' } }
      ]
    }
    expect(docToPlainText(doc)).toBe('已知 $x^2$ 求值\n$y=2x$\n[图片]')
  })

  it('忽略空白段落并压缩多余空行', () => {
    const doc: ContentDoc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '   ' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '正文' }] }
      ]
    }
    expect(docToPlainText(doc)).toBe('正文')
  })

  it('空文档返回空字符串', () => {
    expect(docToPlainText(undefined)).toBe('')
    expect(docToPlainText({ type: 'doc', content: [] })).toBe('')
  })
})

describe('hasContentDoc', () => {
  it('识别有效内容', () => {
    expect(hasContentDoc(undefined)).toBe(false)
    expect(hasContentDoc({ type: 'doc', content: [] })).toBe(false)
    expect(
      hasContentDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '  ' }] }] })
    ).toBe(false)
    expect(
      hasContentDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '题' }] }] })
    ).toBe(true)
    expect(
      hasContentDoc({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'mathInline', attrs: { latex: 'x' } }] }]
      })
    ).toBe(true)
    expect(hasContentDoc({ type: 'doc', content: [{ type: 'mathBlock', attrs: { latex: 'y' } }] })).toBe(true)
    expect(hasContentDoc({ type: 'doc', content: [{ type: 'figure', attrs: { src: '' } }] })).toBe(false)
    expect(
      hasContentDoc({ type: 'doc', content: [{ type: 'figure', attrs: { src: 'data:image/jpeg;base64,AAAA' } }] })
    ).toBe(true)
  })
})

describe('summarizeContent', () => {
  it('统计段落、公式与图形数量', () => {
    const doc: ContentDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: '题干' },
            { type: 'mathInline', attrs: { latex: 'a' } }
          ]
        },
        { type: 'paragraph', content: [{ type: 'text', text: '  ' }] },
        { type: 'mathBlock', attrs: { latex: 'b' } },
        { type: 'figure', attrs: { src: 'data:image/jpeg;base64,AAAA' } },
        { type: 'figure', attrs: { src: '', unresolved: true } }
      ]
    }
    expect(summarizeContent(doc)).toEqual({ paragraphs: 1, math: 2, figures: 2, unresolved: 1 })
  })

  it('空文档返回全零', () => {
    expect(summarizeContent(undefined)).toEqual({ paragraphs: 0, math: 0, figures: 0, unresolved: 0 })
  })
})
