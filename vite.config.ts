import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

export default defineConfig({
  plugins: [vue(), vueDevTools({ launchEditor: 'code' })],
  server: {
    // `yarn dev:server` runs the Worker on 8787; the Vite dev server forwards API calls to it.
    proxy: { '/api': 'http://localhost:8787' },
  },
  test: {
    include: ['{src,worker}/**/*.spec.ts'],
    environment: 'node',
  },
})
