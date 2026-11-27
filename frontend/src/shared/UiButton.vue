<script setup lang="ts">
import Button from 'primevue/button'
import UiIcon from './UiIcon.vue'
withDefaults(
  defineProps<{
    primary?: boolean
    danger?: boolean
    icon?: string
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  { type: 'button' },
)
</script>
<template>
  <Button :type="type" :disabled="disabled" class="btn" :class="{ primary, danger }"
    ><UiIcon v-if="icon" :name="icon" /><slot
  /></Button>
</template>
