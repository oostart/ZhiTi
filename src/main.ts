import { createApp } from 'vue'
import { isTauri } from '@tauri-apps/api/core'
import App from './App.vue'
import UnsupportedEnvironment from './components/UnsupportedEnvironment.vue'
import 'katex/dist/katex.min.css'
import 'katex/contrib/mhchem'
import './style.css'

// 应用只支持桌面端：存储、系统对话框与原始文件都依赖 Tauri。
createApp(isTauri() ? App : UnsupportedEnvironment).mount('#app')
