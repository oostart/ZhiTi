import { invoke } from '@tauri-apps/api/core'

/** 读取系统凭据管理器中的 AI 密钥；不存在时返回 null，不可用时抛错 */
export function getStoredAiKey(): Promise<string | null> {
  return invoke<string | null>('secret_ai_key_get')
}

export function setStoredAiKey(value: string): Promise<void> {
  return invoke<void>('secret_ai_key_set', { value })
}

export function deleteStoredAiKey(): Promise<void> {
  return invoke<void>('secret_ai_key_delete')
}
