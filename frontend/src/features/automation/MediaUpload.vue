<script setup lang="ts">
import { ref } from 'vue'
import { useMutation } from '@tanstack/vue-query'
import { t } from '../../i18n/vi'
import { automationText as m } from '../../i18n/automation'
import { upload } from '../../api'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
const props = defineProps<{ label: string; accept: string }>()
const value = defineModel<string | undefined>()
const emit = defineEmits<{ busy: [v: boolean] }>()
const filename = ref('')
const mutation = useMutation({
  mutationFn: upload,
  onMutate: () => emit('busy', true),
  onSuccess: (r) => {
    value.value = r.url.replace(/^local:/, '')
    filename.value = r.name
  },
  onSettled: () => emit('busy', false),
})
function clear() {
  value.value = undefined
  filename.value = ''
}
function pick(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (file) mutation.mutate(file)
}
</script>
<template>
  <div class="stack">
    <UiField :label="props.label"
      ><input
        type="file"
        :accept="accept"
        :disabled="mutation.isPending.value"
        @change="pick" /></UiField
    ><small v-if="mutation.isPending.value">{{ t.loading }}</small>
    <p v-if="mutation.error.value" class="form-error" role="alert">
      {{ mutation.error.value.message }}
    </p>
    <div v-if="value" class="between wrap">
      <small>{{ filename || m.fileStored }} · {{ value }}</small
      ><UiButton @click="clear">{{ m.removeFile }}</UiButton>
    </div>
  </div>
</template>
