import { createRouter, createWebHashHistory } from 'vue-router'
import TodayView from '../views/TodayView.vue'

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
    { path: '/goals', component: () => import('../views/GoalsView.vue'), meta: { nav: false } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
