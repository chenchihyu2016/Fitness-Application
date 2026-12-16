<script setup lang="ts">
defineProps<{
  text: string | number
  lessLabel: string
  moreLabel: string
  soft?: boolean
  big?: boolean
}>()
defineEmits<{ less: []; more: [] }>()
</script>

<template>
  <div class="stepper" :class="{ soft, big }">
    <button type="button" :aria-label="lessLabel" @click="$emit('less')">−</button>
    <span class="num">{{ text }}</span>
    <button type="button" :aria-label="moreLabel" @click="$emit('more')">+</button>
  </div>
</template>
