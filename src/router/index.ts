import { createRouter, createWebHashHistory } from 'vue-router'

/** Tauri 自定义协议下没有服务端路由，使用 hash 模式最稳。 */
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/papers' },
    { path: '/papers', name: 'papers', component: () => import('../views/ImportView.vue') },
    { path: '/papers/:paperId/cut', name: 'cut', component: () => import('../views/CutView.vue') },
    { path: '/library', name: 'library', component: () => import('../views/BankView.vue') },
    { path: '/export', name: 'export', component: () => import('../views/ExportView.vue') },
    { path: '/settings', name: 'settings', component: () => import('../views/SettingsView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/papers' }
  ]
})
