import { createRouter, createWebHashHistory } from 'vue-router'
import { apps } from '@/apps'

// Hash routing: the gateway serves files, it does not rewrite unknown paths to index.html.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [{ path: '/', redirect: apps[0]!.home }, ...apps.flatMap((a) => a.routes), { path: '/settings', name: 'settings', component: () => import('@/shell/SettingsView.vue') }, { path: '/:rest(.*)*', redirect: apps[0]!.home }],
})
