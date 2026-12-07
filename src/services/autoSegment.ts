import type { PaperSource } from '../utils/source'

/** 自动切题入口已预留，识别逻辑尚未实现。实现时替换 detectPaperRegions 即可。 */
export const AUTO_SEGMENT_ENABLED = false

export interface AutoSegmentQuestion {
  /** 相对整页的归一化坐标 */
  bbox: [number, number, number, number]
  type?: string
  confidence?: number
  /** 本页顶部是上一题的续接 */
  continuation?: boolean
  /** 本题延续到下一页 */
  continuesNext?: boolean
  /** 原卷题号，仅用于展示与核对 */
  originalNo?: string
}

export interface AutoSegmentPageResult {
  page: number
  questions: AutoSegmentQuestion[]
  /** 参考答案区起始 y，没有则为 null */
  answerSectionTop?: number | null
}

export interface AutoSegmentResult {
  pages: AutoSegmentPageResult[]
  warnings: string[]
}

export interface AutoSegmentProgress {
  page: number
  pageCount: number
  message: string
}

export interface AutoSegmentOptions {
  signal?: AbortSignal
  onProgress?: (progress: AutoSegmentProgress) => void
}

export async function detectPaperRegions(
  _source: PaperSource,
  _options?: AutoSegmentOptions
): Promise<AutoSegmentResult> {
  throw new Error('AUTO_SEGMENT_NOT_READY')
}
