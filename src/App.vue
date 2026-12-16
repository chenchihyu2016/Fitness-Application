<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import BottomNav from './components/BottomNav.vue'

const route = useRoute()
const showNav = computed(() => route.meta.nav !== false)
</script>

<template>
  <div class="app">
    <RouterView />
    <BottomNav v-if="showNav" />
  </div>
</template>

<style scoped>
.app {
  max-width: 480px;
  margin: 0 auto;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  padding-top: env(safe-area-inset-top);
}
</style>
