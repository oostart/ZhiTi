import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { isTauri } from '@tauri-apps/api/core'
import App from './App.vue'
import UnsupportedEnvironment from './components/UnsupportedEnvironment.vue'
import { router } from './router'
import 'katex/dist/katex.min.css'
import 'katex/contrib/mhchem'
import './style.css'

// 应用只支持桌面端：存储、系统对话框与原始文件都依赖 Tauri。
if (!isTauri()) {
  createApp(UnsupportedEnvironment).mount('#app')
} else {
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  app.mount('#app')
}
