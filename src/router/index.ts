import { createRouter, createWebHashHistory } from 'vue-router'
import TodayView from '../views/TodayView.vue'
import { markWelcomed, welcomed } from '../lib/welcome'
import { useAccountStore } from '../stores/account'

declare module 'vue-router' {
  interface RouteMeta {
    nav?: boolean
  }
}

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: TodayView },
    { path: '/food', component: () => import('../views/FoodView.vue') },
    { path: '/form', component: () => import('../views/FormView.vue') },
    { path: '/settings', component: () => import('../views/SettingsView.vue') },
    { path: '/welcome', component: () => import('../views/WelcomeView.vue'), meta: { nav: false } },
    { path: '/goals', component: () => import('../views/GoalsView.vue'), meta: { nav: false } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// First use on this device: show the welcome screen once. Someone already signed in skips it.
router.beforeEach((to) => {
  if (to.path === '/welcome' || welcomed()) return
  if (useAccountStore().signedIn) {
    markWelcomed()
    return
  }
  return '/welcome'
})
