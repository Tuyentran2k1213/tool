<script setup lang="ts">
import Dialog from 'primevue/dialog'
import { t } from '../i18n/vi'
import UiIcon from './UiIcon.vue'
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
</script>
<template>
  <Dialog
    :visible="true"
    modal
    :draggable="false"
    :closable="false"
    :close-on-escape="true"
    :dismissable-mask="false"
    :aria-label="title"
    :pt="{
      mask: { class: 'dialog-backdrop' },
      root: { class: 'dialog-shell' },
      header: { class: 'modal-top' },
      headerActions: { hidden: true },
      content: { class: 'dialog-content' },
    }"
    @update:visible="
      (v) => {
        if (!v) emit('close')
      }
    "
    ><template #header
      ><h2>{{ title }}</h2>
      <button type="button" class="icon-only" :aria-label="t.close" @click="emit('close')">
        <UiIcon name="close" /></button></template
    ><slot
  /></Dialog>
</template>
