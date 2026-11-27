<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import UiButton from '../../shared/UiButton.vue'
import { mediaLink, safeUrl, probeMedia } from '../../api'
import { automationText as m } from '../../i18n/automation'
const props = defineProps<{ value: string }>()
const source = computed(() => {
  const url =
    mediaLink(props.value) || (/^\/api\/media\/[\w-]+$/.test(props.value) ? props.value : undefined)
  return url?.startsWith('/api/media/') ? url + '/preview' : safeUrl(url)
})
const opened = ref(false),
  kind = ref(''),
  failed = ref(false)
let gen = 0
watch(
  () => props.value,
  () => {
    gen++
    opened.value = false
    kind.value = ''
    failed.value = false
  },
)
async function preview() {
  const url = source.value
  if (!url || !url.startsWith('/api/media/')) return
  const key = ++gen
  opened.value = true
  try {
    const result = await probeMedia(url)
    if (key === gen) kind.value = result.split('/')[0]
  } catch {
    if (key === gen) failed.value = true
  }
}
</script>
<template>
  <div v-if="source" class="stack">
    <a
      v-if="!source.startsWith('/api/media/') || failed"
      :href="source"
      target="_blank"
      rel="noreferrer"
      >{{ m.previewMedia }}</a
    ><UiButton v-else-if="!opened" @click="preview">{{ m.previewMedia }}</UiButton
    ><video
      v-else-if="kind === 'video'"
      class="media-frame"
      controls
      preload="metadata"
      :src="source"
      @error="failed = true"
    /><audio
      v-else-if="kind === 'audio'"
      controls
      preload="metadata"
      :src="source"
      @error="failed = true"
    /><img
      v-else-if="kind === 'image'"
      class="media-frame"
      :src="source"
      :alt="m.reviewMedia"
      @error="failed = true"
    /><a v-else :href="source" target="_blank" rel="noreferrer">{{ m.previewMedia }}</a>
  </div>
</template>
<style scoped>
.media-frame {
  display: block;
  width: auto;
  max-width: 100%;
  max-height: 48vh;
  object-fit: contain;
  background: #192820;
  border-radius: 6px;
}
audio {
  max-width: 100%;
}
</style>
