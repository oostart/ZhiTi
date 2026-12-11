import type { ContentDoc, ContentNode, RichBlock, RichImageBlock } from '../types'

/**
 * 题目文档的纯结构工具：不依赖 KaTeX 等渲染库，
 * 供 store 等启动路径使用，避免把渲染重库拖进首屏主包。
 */

/** 把结构化内容压平成纯文本，供搜索、AI 分析与旧导出使用 */
export function docToPlainText(doc: ContentDoc | undefined | null): string {
  if (!doc?.content) return ''
  const lines: string[] = []
  for (const node of doc.content) {
    if (node.type === 'paragraph') {
      let line = ''
      for (const child of node.content ?? []) {
        if (child.type === 'text') line += (child.text ?? '').replace(/\u2060/g, '')
        else if (child.type === 'mathInline') line += `$${child.attrs?.latex ?? ''}$`
      }
      if (line.trim()) lines.push(line)
    } else if (node.type === 'mathBlock') {
      lines.push(`$${node.attrs?.latex ?? ''}$`)
    } else if (node.type === 'figure') {
      lines.push('[图片]')
    }
  }
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 判断题目文档是否包含可导出的有效内容（非空段落、公式或已裁剪图形） */
export function hasContentDoc(doc: ContentDoc | undefined | null): boolean {
  return (doc?.content ?? []).some((node) => {
    if (node.type === 'paragraph') {
      return (node.content ?? []).some(
        (child) => (child.type === 'text' && !!child.text?.trim()) || child.type === 'mathInline'
      )
    }
    if (node.type === 'mathBlock') return true
    if (node.type === 'figure') return !!node.attrs?.src
    return false
  })
}

export function summarizeContent(doc: ContentDoc | undefined | null): {
  paragraphs: number
  math: number
  figures: number
  unresolved: number
} {
  const result = { paragraphs: 0, math: 0, figures: 0, unresolved: 0 }
  for (const node of doc?.content ?? []) {
    if (node.type === 'paragraph') {
      const hasText = (node.content ?? []).some(
        (child) => (child.type === 'text' && child.text?.trim()) || child.type === 'mathInline'
      )
      if (hasText) result.paragraphs++
      result.math += (node.content ?? []).filter((child) => child.type === 'mathInline').length
    } else if (node.type === 'mathBlock') {
      result.math++
    } else if (node.type === 'figure') {
      result.figures++
      if (node.attrs?.unresolved) result.unresolved++
    }
  }
  return result
}

/** 整行独立公式：$$...$$（行首行尾不允许多余空白，保证来回转换一字不差） */
const DISPLAY_LINE = /^\$\$([\s\S]+?)\$\$$/
/** 行内公式：$...$ */
const INLINE_MATH = /\$([^$\n]+?)\$/g

function figureToBlock(node: ContentNode): RichImageBlock {
  const attrs = node.attrs ?? {}
  const raw = attrs.bbox
  const bbox =
    Array.isArray(raw) && raw.length >= 4
      ? (raw.slice(0, 4).map((value) => Number(value)) as [number, number, number, number])
      : null
  const align = attrs.align === 'left' || attrs.align === 'right' ? attrs.align : 'center'
  const offsetX = Number(attrs.offsetX)
  return {
    type: 'image',
    src: typeof attrs.src === 'string' ? attrs.src : '',
    bbox,
    width: Number(attrs.width ?? 1) || 1,
    align,
    offsetX: Number.isFinite(offsetX) ? Math.max(0, Math.min(1, offsetX)) : undefined,
    gapBefore: Number(attrs.gapBefore ?? 1),
    unresolved: !!attrs.unresolved
  }
}

function blockToFigure(block: RichImageBlock): ContentNode {
  return {
    type: 'figure',
    attrs: {
      src: block.src ?? '',
      bbox: block.bbox ?? null,
      unresolved: !!block.unresolved,
      width: block.width,
      align: block.align,
      offsetX: block.offsetX,
      gapBefore: block.gapBefore ?? 1
    }
  }
}

/**
 * 题目文档 → 图文块：与答案区同一套渲染。
 * 连续的段落/独立公式合并成一个文字块（换行保留），图形按原位置变成图片块。
 * 空段落也保留成空行，保证「文本 → 文档 → 文本」来回不丢内容。
 */
export function docToBlocks(doc: ContentDoc | undefined | null): RichBlock[] {
  const blocks: RichBlock[] = []
  let pending: string[] = []
  const flush = () => {
    if (pending.length) blocks.push({ type: 'text', text: pending.join('\n') })
    pending = []
  }

  for (const node of doc?.content ?? []) {
    if (node.type === 'paragraph') {
      let line = ''
      for (const child of node.content ?? []) {
        if (child.type === 'text') line += (child.text ?? '').replace(/\u2060/g, '')
        else if (child.type === 'mathInline') line += `$${child.attrs?.latex ?? ''}$`
      }
      pending.push(line)
    } else if (node.type === 'mathBlock') {
      const latex = String(node.attrs?.latex ?? '')
      if (latex.trim()) pending.push(`$$${latex}$$`)
    } else if (node.type === 'figure') {
      flush()
      blocks.push(figureToBlock(node))
    }
  }
  flush()
  return blocks
}

/**
 * 一行文本 → 段落节点（行内 $...$ 拆成公式节点；整行 $$...$$ 变成独立公式节点）。
 * 公式内容按原样保存，保证「文本 → 文档 → 文本」来回一字不差。
 */
function lineToNode(line: string): ContentNode {
  const display = line.match(DISPLAY_LINE)
  if (display) return { type: 'mathBlock', attrs: { latex: display[1] } }

  const children: ContentNode[] = []
  let lastIndex = 0
  INLINE_MATH.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = INLINE_MATH.exec(line))) {
    if (match.index > lastIndex) children.push({ type: 'text', text: line.slice(lastIndex, match.index) })
    children.push({ type: 'mathInline', attrs: { latex: match[1] } })
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < line.length) children.push({ type: 'text', text: line.slice(lastIndex) })
  return { type: 'paragraph', content: children }
}

/** 图文块 → 题目文档：文字块按行拆成段落/公式节点，图片块变回图形节点 */
export function blocksToDoc(blocks: RichBlock[]): ContentDoc {
  const content: ContentNode[] = []
  for (const block of blocks) {
    if (block.type === 'text') {
      for (const line of block.text.replace(/\r\n/g, '\n').split('\n')) {
        content.push(lineToNode(line))
      }
    } else {
      content.push(blockToFigure(block))
    }
  }
  return { type: 'doc', content }
}

/** 图文块里的全部文字（图形不进文本，编辑时作为附图） */
export function blocksToText(blocks: RichBlock[]): string {
  return blocks
    .filter((block): block is Extract<RichBlock, { type: 'text' }> => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
}

/** 图片块能否按行上移/下移：只有与文字块相邻时才有行可挪 */
export function canMoveFigure(blocks: RichBlock[], index: number, direction: -1 | 1): boolean {
  const neighbor = blocks[index + direction]
  return !!neighbor && neighbor.type === 'text'
}

/**
 * 把图片块挪到相邻文字块的上一行/下一行之间：
 * 上移 = 跨过上方文字块的最后一行；下移 = 跨过下方文字块的第一行。
 * 挪不动时返回 null。
 */
export function moveFigureBlock(blocks: RichBlock[], index: number, direction: -1 | 1): RichBlock[] | null {
  const figure = blocks[index]
  if (!figure || figure.type !== 'image') return null
  const neighborIndex = index + direction
  const neighbor = blocks[neighborIndex]
  if (!neighbor || neighbor.type !== 'text') return null

  const lines = neighbor.text.replace(/\r\n/g, '\n').split('\n')
  if (!lines.length) return null
  const moved = direction === -1 ? lines.pop()! : lines.shift()!
  const rest = lines.join('\n')
  const restBlock: RichBlock[] = rest ? [{ type: 'text', text: rest }] : []
  const movedBlock: RichBlock[] = [{ type: 'text', text: moved }]

  const before = blocks.slice(0, Math.min(index, neighborIndex))
  const after = blocks.slice(Math.max(index, neighborIndex) + 1)
  return direction === -1
    ? [...before, ...restBlock, figure, ...movedBlock, ...after]
    : [...before, ...movedBlock, figure, ...restBlock, ...after]
}
