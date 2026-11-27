<script setup lang="ts">
import UiIcon from './UiIcon.vue'
defineProps<{ icon: string; title: string; desc?: string }>()
</script>
<template>
  <div class="empty">
    <div class="empty-mark"><UiIcon :name="icon" /></div>
    <h3>{{ title }}</h3>
    <p v-if="desc">{{ desc }}</p>
    <slot />
  </div>
</template>
