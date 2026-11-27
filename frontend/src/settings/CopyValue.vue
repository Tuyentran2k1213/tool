<script setup lang="ts">
import UiCopy from '../shared/UiCopy.vue'
defineProps<{ value: string }>()
</script>
<template>
  <div class="stack">
    <pre class="inline-code" tabindex="0">{{ value }}</pre>
    <div><UiCopy :key="value" :value="value" /></div>
  </div>
</template>
