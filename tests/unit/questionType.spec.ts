import { describe, expect, it } from 'vitest'
import { guessQuestionType } from '../../src/utils/questionType'

describe('guessQuestionType', () => {
  it('空文本归为其他', () => {
    expect(guessQuestionType('')).toBe('其他')
    expect(guessQuestionType('   \n ')).toBe('其他')
  })

  it('识别带选项与括号的单选题', () => {
    expect(guessQuestionType('（ ）关于牛顿第一定律，下列说法正确的是\nA. 甲\nB. 乙')).toBe('单选题')
  })

  it('识别多选题关键词', () => {
    expect(guessQuestionType('下列说法中正确的是（　）')).toBe('多选题')
  })

  it('识别填空题的括号与下划线', () => {
    expect(guessQuestionType('____ 是力的单位')).toBe('填空题')
  })

  it('识别判断题、阅读、作文、实验', () => {
    expect(guessQuestionType('判断下列说法是否正确')).toBe('判断题')
    expect(guessQuestionType('阅读下面短文，回答问题')).toBe('阅读理解')
    expect(guessQuestionType('请以“我的老师”为题写一篇作文')).toBe('作文题')
    expect(guessQuestionType('某同学设计实验探究加速度与力的关系')).toBe('实验题')
  })

  it('识别计算题与默认解答题', () => {
    expect(guessQuestionType('计算 2+2 的值')).toBe('计算题')
    expect(guessQuestionType('如图所示，分析物体受力情况')).toBe('解答题')
  })
})
