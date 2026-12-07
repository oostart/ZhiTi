import { describe, expect, it } from 'vitest'
import { AUTO_SEGMENT_ENABLED, detectPaperRegions } from '../../src/services/autoSegment'
import type { PaperSource } from '../../src/utils/source'

const source = { kind: 'pdf', pageCount: 1 } as unknown as PaperSource

describe('自动切题预留接口', () => {
  it('功能开关默认关闭', () => {
    expect(AUTO_SEGMENT_ENABLED).toBe(false)
  })

  it('未实现时给出明确错误，方便界面提示', async () => {
    await expect(detectPaperRegions(source)).rejects.toThrow('AUTO_SEGMENT_NOT_READY')
  })
})
