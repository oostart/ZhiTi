#!/usr/bin/env node
/**
 * 清理 WebView2 的 HTTP 磁盘缓存。缓存在少数情况下会损坏，导致开发模式启动后纯白屏。
 * 执行前请先关闭应用；只删除缓存目录，不影响题库数据、设置与 localStorage。
 */
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') {
  console.error('该脚本仅支持 Windows。')
  process.exit(1)
}

// 只清理开发版默认目录，避免误删安装版和用户自定义目录中的数据。
const root = fileURLToPath(new URL('../src-tauri/target/debug/', import.meta.url))
const base = join(root, 'WebView2', 'EBWebView', 'Default')
const targets = ['Cache', 'Code Cache', 'GPUCache', 'Service Worker']

for (const name of targets) {
  const path = join(base, name)
  try {
    await rm(path, { recursive: true, force: true })
    console.log(`已清理 ${name}`)
  } catch (error) {
    console.warn(`清理 ${name} 失败：${error.message}`)
  }
}

console.log('WebView2 缓存清理完成。若应用正在运行，请先关闭后重新执行。')
