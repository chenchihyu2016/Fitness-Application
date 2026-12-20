<script setup lang="ts">
import { useRoute } from 'vue-router'

const route = useRoute()
const tabs = [
  { to: '/', key: 'today', icon: 'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12' },
  { to: '/food', key: 'food', icon: '' },
  { to: '/form', key: 'form', icon: '' },
  { to: '/settings', key: 'settings', icon: '' },
]
const active = (to: string) => route.path === to
</script>

<template>
  <nav class="nav">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.key"
      :to="tab.to"
      class="tab"
      :class="{ on: active(tab.to) }"
      :aria-current="active(tab.to) ? 'page' : undefined"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <g
          fill="none"
          :stroke="active(tab.to) ? '#D97757' : '#6B6862'"
          :stroke-width="active(tab.to) ? 2 : 1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path v-if="tab.key === 'today'" :d="tab.icon" />
          <template v-else-if="tab.key === 'food'">
            <circle cx="12" cy="13" r="7" />
            <path d="M12 6V3M9 4h6" />
          </template>
          <template v-else-if="tab.key === 'form'">
            <rect x="3" y="6" width="13" height="12" rx="2.5" />
            <path d="M16 10.5l5-3v9l-5-3" />
          </template>
          <template v-else>
            <circle cx="12" cy="12" r="3" />
            <path
              d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"
            />
          </template>
        </g>
      </svg>
      {{ $t(`nav.${tab.key}`) }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.nav {
  height: calc(72px + env(safe-area-inset-bottom));
  flex: none;
  border-top: 1px solid var(--line);
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: center;
  padding-bottom: calc(8px + env(safe-area-inset-bottom));
  background: var(--bg);
}
.tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  font-size: 11px;
  color: var(--text-2);
}
.tab.on {
  font-weight: 700;
  color: var(--accent);
}
</style>
