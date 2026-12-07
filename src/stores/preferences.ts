import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import { repository } from '../services/repository'
import type { ExportOptions } from '../types'
import type { ExportFormat } from '../utils/exporters'

const STORAGE_KEY = 'export.prefs'

/** 记住上一次的导出格式与排版设置，下次进入导出页直接恢复。 */
export const useExportPreferences = defineStore('exportPreferences', () => {
  const format = ref<ExportFormat>('pdf')
  const options = reactive<Partial<ExportOptions>>({})
  let loaded = false

  async function load(): Promise<void> {
    if (loaded) return
    loaded = true
    try {
      const saved = await repository.getSetting<{ format?: ExportFormat; options?: Partial<ExportOptions> }>(
        STORAGE_KEY
      )
      if (!saved) return
      if (saved.format) format.value = saved.format
      if (saved.options) Object.assign(options, saved.options)
    } catch {
      /* 读取失败时使用默认值 */
    }
  }

  function save(): void {
    if (!loaded) return
    void repository.setSetting(STORAGE_KEY, { format: format.value, options: { ...options } })
  }

  return { format, options, load, save }
})
