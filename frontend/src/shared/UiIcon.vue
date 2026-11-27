<script setup lang="ts">
import { glyphs } from './icons'
defineProps<{ name: string }>()
</script>
<template>
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path :d="glyphs[name as keyof typeof glyphs]" />
  </svg>
</template>
