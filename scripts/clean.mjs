#!/usr/bin/env node
/**
 * 清理本机构建产物，释放磁盘空间。
 * 可执行文件旁可能存有题库，只清理明确的构建缓存。
 */
import { rm, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(process.cwd())
const targets = [
  'dist',
  'coverage',
  'node_modules/.vite',
  ...['debug', 'release'].flatMap((profile) =>
    ['.fingerprint', 'build', 'deps', 'incremental'].map((dir) => `src-tauri/target/${profile}/${dir}`)
  )
]

async function sizeOf(path) {
  try {
    const info = await stat(path)
    if (!info.isDirectory()) return info.size
    const { readdir } = await import('node:fs/promises')
    const entries = await readdir(path, { withFileTypes: true })
    let total = 0
    for (const entry of entries) {
      total += await sizeOf(resolve(path, entry.name))
    }
    return total
  } catch {
    return 0
  }
}

let freed = 0
for (const target of targets) {
  const path = resolve(root, target)
  const size = await sizeOf(path)
  if (!size) continue
  await rm(path, { recursive: true, force: true })
  freed += size
  console.log(`已删除 ${target}（${(size / 1024 / 1024).toFixed(1)} MB）`)
}

if (!freed) console.log('没有需要清理的构建产物。')
else console.log(`清理完成，共释放 ${(freed / 1024 / 1024).toFixed(1)} MB。`)
