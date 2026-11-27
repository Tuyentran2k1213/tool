<script setup lang="ts">
import UiIcon from './UiIcon.vue'
defineProps<{ title: string; meta?: string; icon?: string }>()
</script>
<template>
  <div class="list-item">
    <span v-if="icon" class="item-leading"><UiIcon :name="icon" /></span>
    <div class="list-main">
      <strong>{{ title }}</strong
      ><small v-if="meta">{{ meta }}</small
      ><slot name="meta" />
    </div>
    <div class="mini-actions"><slot /></div>
  </div>
</template>
