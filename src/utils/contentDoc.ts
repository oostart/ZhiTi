import type { ContentDoc } from '../types'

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
