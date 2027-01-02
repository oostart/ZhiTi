import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: './',
  server: {
    // Windows 的 localhost 可能只解析到 IPv6；固定 IPv4，与 Tauri devUrl 保持一致。
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    watch: {
      // 避免监听 cargo 正在写入的构建产物，以及编辑器/Agent 原子写入产生的临时目录，
      // 否则 Windows 上会因文件被锁定触发 EBUSY，导致 Vite 退出、桌面端只剩白屏。
      ignored: ['**/.zhiti/**', '**/src-tauri/**', '**/*.tmpdir/**', '**/*.tmpdir', '**/*.tmp', '**/*.swp']
    }
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600
  }
})
