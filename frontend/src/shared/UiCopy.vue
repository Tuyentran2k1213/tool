<script setup lang="ts">
import { ref } from 'vue'
import { t } from '../i18n/vi'
import UiButton from './UiButton.vue'
const props = defineProps<{ value: string }>()
const ok = ref(false),
  fallback = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(props.value)
    ok.value = true
  } catch {
    fallback.value = true
  }
}
</script>
<template>
  <textarea
    v-if="fallback"
    readonly
    :value="value"
    :aria-label="t.copy"
    @focus="($event.target as HTMLTextAreaElement).select()"
  /><UiButton icon="copy" @click="copy">{{ ok ? t.copied : t.copy }}</UiButton>
</template>
