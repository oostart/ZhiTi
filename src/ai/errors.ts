/** 错误分类：界面据此展示统一、可操作的中文提示，而不是裸的浏览器/接口英文报错。 */
export type AiErrorKind = 'config' | 'network' | 'auth' | 'quota' | 'timeout' | 'model' | 'server' | 'empty'

export class AiError extends Error {
  readonly kind: AiErrorKind
  readonly status?: number

  constructor(kind: AiErrorKind, message: string, status?: number, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'AiError'
    this.kind = kind
    this.status = status
  }
}

/** 界面统一读取错误文案的入口：非 AiError 也给出可读中文。 */
export function aiErrorMessage(error: unknown, fallback = 'AI 调用失败'): string {
  if (error instanceof Error && error.message.trim()) return error.message
  return fallback
}
