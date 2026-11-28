<script setup lang="ts">
import { watch } from 'vue'
import { useFieldValue } from 'vee-validate'
import { useMutation } from '@tanstack/vue-query'
import { request, safeUrl } from '../../api'
import UiButton from '../../shared/UiButton.vue'
import { automationText as m } from '../../i18n/automation'
import { dateOrBlank } from './model'
const props = defineProps<{ settings: () => Record<string, string | number> }>()
const locator = useFieldValue<string>('locator')
type Sample = { items: { title: string; url: string; publishedAt: string }[] }
const preview = useMutation({
  mutationFn: () =>
    request<Sample>('automation/preview-html', { locator: locator.value, settings: props.settings() }),
})
watch(
  () => JSON.stringify([locator.value, props.settings()]),
  () => preview.reset(),
)
</script>
<template>
  <div class="stack">
    <div>
      <UiButton :disabled="!locator || preview.isPending.value" @click="preview.mutate()">{{
        preview.isPending.value ? m.crawlChecking : m.crawlPreview
      }}</UiButton>
    </div>
    <p v-if="preview.error.value" role="alert" class="form-error">{{ preview.error.value.message }}</p>
    <section v-if="preview.data.value" class="subform">
      <h3>{{ m.crawlSample }}</h3>
      <ul>
        <li v-for="item in preview.data.value.items" :key="item.url">
          <a :href="safeUrl(item.url)" target="_blank" rel="noreferrer">{{ item.title }}</a> ·
          {{ dateOrBlank(item.publishedAt) }}
        </li>
      </ul>
    </section>
  </div>
</template>
