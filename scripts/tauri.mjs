#!/usr/bin/env node
/** 启动 Tauri，并为 Windows 原生编译准备独立、可写的临时目录。 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
let temp

if (process.platform === 'win32') {
  // MSVC 的 /Z7 会在 TEMP 中记录编译命令行；使用项目内短路径，避免系统临时目录异常导致 D8050。
  const tempRoot = join(root, 'src-tauri', 'target', '.tmp')
  await mkdir(tempRoot, { recursive: true })
  temp = await mkdtemp(join(tempRoot, 'zhiti-'))
  process.env.TEMP = temp
  process.env.TMP = temp
}

const cli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js')
const child = spawn(process.execPath, [cli, ...args], {
  cwd: root,
  env: process.env,
  stdio: 'inherit'
})

child.once('error', (error) => {
  console.error(`无法启动 Tauri：${error.message}`)
  process.exitCode = 1
})
child.once('exit', (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1)
  if (temp) {
    // 只清理本次启动创建的目录，不影响其他构建进程。
    void rm(temp, { recursive: true, force: true }).catch(() => {})
  }
})
