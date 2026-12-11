import { describe, expect, it } from 'vitest'
import { blocksToDoc, blocksToText, docToBlocks } from '../../src/utils/contentDoc'
import type { ContentDoc, ContentNode, RichBlock } from '../../src/types'

const paragraph = (text: string): ContentNode => ({
  type: 'paragraph',
  content: [{ type: 'text', text }]
})

describe('docToBlocks', () => {
  it('把连续段落合并成一个文字块，并保留换行', () => {
    const doc: ContentDoc = {
      type: 'doc',
      content: [paragraph('证明：'), paragraph('因为 $DE$ 平行于平面')]
    }
    expect(docToBlocks(doc)).toEqual([{ type: 'text', text: '证明：\n因为 $DE$ 平行于平面' }])
  })

  it('行内公式与独立公式都还原成 LaTeX 定界符', () => {
    const doc: ContentDoc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '设 ' }, { type: 'mathInline', attrs: { latex: 'CC_1=2' } }] },
        { type: 'mathBlock', attrs: { latex: 'a^2+b^2=c^2' } }
      ]
    }
    expect(blocksToText(docToBlocks(doc))).toBe('设 $CC_1=2$\n$$a^2+b^2=c^2$$')
  })

  it('图形按原位置变成图片块，并保留裁剪坐标与宽度', () => {
    const doc: ContentDoc = {
      type: 'doc',
      content: [
        paragraph('如图'),
        { type: 'figure', attrs: { src: 'data:image/png;base64,AAA', bbox: [0.1, 0.2, 0.3, 0.4], width: 0.5, align: 'left' } },
        paragraph('求证')
      ]
    }
    expect(docToBlocks(doc)).toEqual([
      { type: 'text', text: '如图' },
      { type: 'image', src: 'data:image/png;base64,AAA', bbox: [0.1, 0.2, 0.3, 0.4], width: 0.5, align: 'left', gapBefore: 1, unresolved: false },
      { type: 'text', text: '求证' }
    ])
  })
})

describe('blocksToDoc', () => {
  it('文本与文档来回转换不丢内容（含空行）', () => {
    const text = '设 $x=1$\n\n求证：$a=b$'
    const doc = blocksToDoc([{ type: 'text', text }])
    expect(blocksToText(docToBlocks(doc))).toBe(text)
  })

  it('整行 $$...$$ 存成独立公式节点，行内 $...$ 存成行内公式节点', () => {
    const doc = blocksToDoc([{ type: 'text', text: '$$a^2$$' }, { type: 'text', text: '设 $x$ 成立' }])
    expect(doc.content?.[0]).toEqual({ type: 'mathBlock', attrs: { latex: 'a^2' } })
    expect(doc.content?.[1]).toEqual({
      type: 'paragraph',
      content: [
        { type: 'text', text: '设 ' },
        { type: 'mathInline', attrs: { latex: 'x' } },
        { type: 'text', text: ' 成立' }
      ]
    })
  })

  it('图片块变回图形节点，缺省字段补默认值', () => {
    const blocks: RichBlock[] = [{ type: 'image', bbox: [0, 0, 1, 1], width: 1, align: 'center' }]
    expect(blocksToDoc(blocks).content?.[0]).toEqual({
      type: 'figure',
      attrs: { src: '', bbox: [0, 0, 1, 1], unresolved: false, width: 1, align: 'center', gapBefore: 1 }
    })
  })
})
