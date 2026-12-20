<script setup lang="ts">
/** Green check or red cross in a circle, shown beside a connection status. */
defineProps<{ bad?: boolean }>()
</script>

<template>
  <svg width="14" height="14" viewBox="0 0 18 18" aria-hidden="true" style="flex: none">
    <template v-if="bad">
      <circle cx="9" cy="9" r="8" fill="#C2412A" />
      <path
        d="M6.3 6.3l5.4 5.4M11.7 6.3l-5.4 5.4"
        fill="none"
        stroke="#FFFFFF"
        stroke-width="1.8"
        stroke-linecap="round"
      />
    </template>
    <template v-else>
      <circle cx="9" cy="9" r="8" fill="#3E8E5A" />
      <path
        d="M5.5 9.2l2.3 2.3 4.7-4.8"
        fill="none"
        stroke="#FFFFFF"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </template>
  </svg>
</template>
