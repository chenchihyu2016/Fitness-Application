import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { t } from './i18n'
import './assets/base.css'

const app = createApp(App)
app.config.globalProperties.$t = t
app.use(createPinia()).use(router).mount('#app')

// Offline support and "add to home screen". Only in the built app, so dev reloads stay fresh.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'))
}
