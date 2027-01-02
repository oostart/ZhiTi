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
  // 工作区可能带有低完整性标签，导致产出的 EXE 无法写入 WebView2 默认目录。
  // 仅更改开发构建产物位置，安装包仍使用 Tauri 的标准输出路径。
  if (args.includes('dev') && !process.env.CARGO_TARGET_DIR) {
    process.env.CARGO_TARGET_DIR = `${root}-cargo-target`
  }
  // MSVC 的 /Z7 会在 TEMP 中记录编译命令行，使用构建目录下的临时目录避免 D8050。
  const tempRoot = join(process.env.CARGO_TARGET_DIR || join(root, 'src-tauri', 'target'), '.tmp')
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
