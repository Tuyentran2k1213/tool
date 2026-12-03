<script setup lang="ts">
import { computed, ref } from 'vue'
import { Field } from 'vee-validate'
import { z } from 'zod'
import { request, safeUrl } from '../../api'
import { t } from '../../i18n/vi'
import { automationText as m } from '../../i18n/automation'
import HtmlPreview from './HtmlPreview.vue'
import SaveForm from '../../settings/SaveForm.vue'
import KeyEditor from '../../settings/KeyEditor.vue'
import UiField from '../../shared/UiField.vue'
import { required, read, type FormValues } from '../../settings/model'
import { attrsToValues, type AutomationState, type Source } from './model'
const props = defineProps<{ model: AutomationState; source?: Source; dailySetup?: boolean }>(),
  emit = defineEmits<{ saved: [] }>()
const types = computed(() =>
  props.dailySetup
    ? props.model.sourceTypes.filter((s) =>
        ['threads_feed', 'threads_search', 'threads_account'].includes(s.id),
      )
    : props.model.sourceTypes,
)
const type = ref(
  props.source?.type ||
    (props.dailySetup ? 'threads_search' : types.value.find((s) => s.available !== false)?.id) ||
    '',
)
const adapter = computed(() => props.model.sourceTypes.find((a) => a.id === type.value))
const publicEditor = ref<InstanceType<typeof KeyEditor>>(),
  secretEditor = ref<InstanceType<typeof KeyEditor>>()
const schema = z.object({ name: required(100), locator: required(4096) })
const knownSettings = computed(() => {
  const fields = adapter.value?.fields?.filter((v) => !v.secret) || []
  const extras: { key: string; label: string }[] =
    type.value.endsWith('_link') ||
    ['threads_post', 'threads_selection', 'conversation_import'].includes(type.value)
      ? []
      : [{ key: 'limit', label: m.limit }]
  if (/publisher_|douyin_feed/.test(type.value))
    extras.push({ key: 'allowedMediaHosts', label: m.allowedMediaHosts })
  if (type.value === 'douyin_items') extras.push({ key: 'itemIds', label: m.itemIds })
  if (type.value === 'youtube_search')
    extras.push({ key: 'regionCode', label: m.region }, { key: 'windowDays', label: m.window })
  if (type.value.startsWith('tiktok_')) extras.push({ key: 'businessId', label: m.businessId })
  if (type.value.startsWith('facebook_')) extras.push({ key: 'apiVersion', label: m.graphApi })
  return [...fields, ...extras.filter((e) => !fields.some((f) => f.key === e.key))]
})
function sourceSettings() {
  const settings: Record<string, string | number> = { ...props.source?.settings }
  for (const [key, value] of Object.entries(publicEditor.value?.readEdits() || {})) {
    if (value === null) delete settings[key]
    else settings[key] = value
  }
  return settings
}
async function save(v: FormValues) {
  await request('automation/sources', {
    id: props.source?.id,
    type: type.value,
    name: read(v, 'name').trim(),
    locator: read(v, 'locator').trim(),
    settings: sourceSettings(),
    secrets: secretEditor.value?.readEdits() || {},
  })
  emit('saved')
}
</script>
<template>
  <SaveForm
    :schema="schema"
    :save="save"
    :initial="{ name: source?.name || '', locator: source?.locator || '' }"
    ><UiField :label="t.name"><Field name="name" required maxlength="100" /></UiField
    ><UiField :label="m.sourceType"
      ><select v-model="type" required :disabled="!!source">
        <option v-for="a in types" :key="a.id" :value="a.id" :disabled="a.available === false">
          {{ a.label }}
        </option>
      </select></UiField
    >
    <UiField :label="adapter?.locatorLabel || m.locator"
      ><Field name="locator" required maxlength="4096"
    /></UiField>
    <p v-if="adapter?.guide" class="notice">
      {{ adapter.guide }}
      <a v-if="safeUrl(adapter.url)" :href="safeUrl(adapter.url)" target="_blank" rel="noreferrer">{{
        m.guidance
      }}</a>
    </p>
    <KeyEditor
      :key="type + '-settings'"
      ref="publicEditor"
      :allow-extras="false"
      :fields="knownSettings"
      :values="attrsToValues(source?.settings || {})"
    />
    <HtmlPreview v-if="type === 'public_html'" :settings="sourceSettings" />
    <KeyEditor
      v-if="adapter?.secretKeys?.length"
      :key="type + '-secrets'"
      ref="secretEditor"
      secret
      :allow-extras="false"
      :fields="(adapter?.secretKeys || []).map((key) => ({ key, label: key }))"
      :known="source?.secretKeys || []"
    />
  </SaveForm>
</template>
