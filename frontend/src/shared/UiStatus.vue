<script setup lang="ts">
import { t } from '../i18n/vi'
defineProps<{ value: string }>()
</script>
<template>
  <span
    class="pill"
    :class="{
      good: ['published', 'online'].includes(value),
      warn: ['awaiting_manual', 'needs_review'].includes(value),
      bad: value === 'failed',
    }"
    >{{ t.status[value as keyof typeof t.status] || value }}</span
  >
</template>
