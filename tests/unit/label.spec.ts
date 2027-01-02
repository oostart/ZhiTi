import { describe, expect, it } from 'vitest'
import { UNKNOWN_SUBJECT, answerTag, questionTag, subjectName, formatDate } from '../../src/utils/label'

describe('label', () => {
  it('按本地日期显示，缺失或无效时显示占位符', () => {
    expect(formatDate(new Date(2026, 1, 3, 0, 1).toISOString())).toBe('2026-02-03')
    expect(formatDate('')).toBe('—')
    expect(formatDate('invalid')).toBe('—')
  })

  it('学科为空时回退为未设学科', () => {
    expect(subjectName('')).toBe(UNKNOWN_SUBJECT)
    expect(subjectName('   ')).toBe(UNKNOWN_SUBJECT)
    expect(subjectName(null)).toBe(UNKNOWN_SUBJECT)
    expect(subjectName(undefined)).toBe(UNKNOWN_SUBJECT)
  })

  it('去除学科首尾空格', () => {
    expect(subjectName('  物理 ')).toBe('物理')
  })

  it('题目编号为学科 + 试卷内序号', () => {
    expect(questionTag('物理', 3)).toBe('物理3')
    expect(questionTag('', 1)).toBe(`${UNKNOWN_SUBJECT}1`)
  })

  it('答案编号在题目编号后追加“答案”', () => {
    expect(answerTag('数学', 12)).toBe('数学12答案')
  })
})
