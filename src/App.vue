<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import BottomNav from './components/BottomNav.vue'
import { useProgramStore } from './stores/program'
import { useSheetDataStore } from './stores/sheetData'
import { useAccountStore } from './stores/account'
import { preloadPicker } from './lib/picker'
import { watch } from 'vue'

// Read the program and the sheet data as soon as the sheet is reachable, on any screen.
useProgramStore()
useSheetDataStore()

// Load Google's file picker as soon as someone is signed in, so the button opens it at once.
const account = useAccountStore()
watch(
  () => account.signedIn && !account.demo,
  (on) => on && preloadPicker(),
  { immediate: true },
)

const route = useRoute()
const showNav = computed(() => route.meta.nav !== false)
</script>

<template>
  <div class="app">
    <RouterView v-slot="{ Component, route: r }">
      <Transition name="fade" mode="out-in">
        <component :is="Component" :key="r.path" />
      </Transition>
    </RouterView>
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
