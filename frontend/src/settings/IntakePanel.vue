<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Field } from 'vee-validate'
import { z } from 'zod'
import UiField from '../shared/UiField.vue'
import UiButton from '../shared/UiButton.vue'
import UiItem from '../shared/UiItem.vue'
import { dateLabel, localInput, request } from '../api'
import { UI } from '../limits'
import { t } from '../i18n/vi'
import { errorText, limit, read, required, type FormValues } from './model'
import { settingsText as m } from '../i18n/settings'
import SaveForm from './SaveForm.vue'
interface Source {
  id: string
  name: string
  total: number
  imported: number
  status: keyof typeof t.intakeStatuses
  nextAt: string | null
  intervalDays: number
}
const emit = defineEmits<{ refresh: [] }>()
const format = ref('text'),
  content = ref(''),
  scheduled = ref(false),
  msg = ref(''),
  error = ref(''),
  busy = ref(false)
const sources = ref<Source[]>([]),
  formKey = ref(0)
const initial = {
  format: 'text',
  content: '',
  name: '',
  start: localInput(new Date(Date.now() + UI.hourMs)),
  days: 1,
}
const baseSchema = z.object({
  format: z.enum(['text', 'csv', 'json']),
  content: z.string().trim().min(1, t.required),
})
const schema = computed(() =>
  scheduled.value
    ? baseSchema.extend({
        name: required(limit.name),
        start: required(limit.name),
        days: z.coerce.number().int().min(1).max(limit.days),
      })
    : baseSchema,
)
async function fetchSources() {
  sources.value = (await request<{ sources: Source[] }>('intake', { action: 'list' })).sources
}
onMounted(async () => {
  try {
    await fetchSources()
  } catch (e) {
    error.value = errorText(e)
  }
})
async function fileChanged(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0]
  if (!file) return
  try {
    if (file.size > UI.intakeMaxBytes) throw Error(t.intakeLimit)
    const data = await file.arrayBuffer()
    const source = new TextDecoder('utf-8', { fatal: true }).decode(data)
    const suffix = file.name.split('.').pop()?.toLowerCase()
    format.value = suffix === 'csv' || suffix === 'json' ? suffix : 'text'
    content.value = source
    error.value = ''
    msg.value = ''
  } catch (e) {
    error.value = errorText(e)
  }
  input.value = ''
}
async function save(values: FormValues) {
  const raw = read(values, 'content')
  if (new TextEncoder().encode(raw).length > UI.intakeMaxBytes) throw Error(t.intakeLimit)
  const data = {
    action: scheduled.value ? 'source' : 'import',
    format: read(values, 'format'),
    content: raw,
    ...(scheduled.value
      ? {
          name: read(values, 'name'),
          startsAt: new Date(read(values, 'start')).toISOString(),
          intervalDays: Number(values.days),
        }
      : {}),
  }
  const result = await request<{ count: number; replayed: boolean }>('intake', data)
  msg.value = (result.replayed ? t.replayed : t.savedCount) + ' ' + result.count
  error.value = ''
  content.value = ''
  formKey.value++
  emit('refresh')
  try {
    await fetchSources()
  } catch (e) {
    error.value = errorText(e)
  }
}
async function cancel(source: Source) {
  if (busy.value || !window.confirm(m.cancelSource)) return
  busy.value = true
  try {
    await request('intake', { action: 'cancel', id: source.id })
    await fetchSources()
    error.value = ''
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="stack">
    <p v-if="msg" class="notice" role="status">{{ msg }}</p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <SaveForm
      :key="formKey"
      :schema="schema"
      :initial="initial"
      :save="save"
      :label="scheduled ? t.intakeSchedule : t.importDraft"
    >
      <div class="grid2">
        <UiField :label="t.format"
          ><Field name="format" v-model="format" as="select"
            ><option value="text">{{ t.txt }}</option>
            <option value="csv">{{ t.csv }}</option>
            <option value="json">{{ t.json }}</option></Field
          ></UiField
        >
        <UiField :label="t.intakeFile"
          ><input
            type="file"
            accept=".txt,.csv,.json,text/plain,text/csv,application/json"
            @change="fileChanged"
        /></UiField>
      </div>
      <UiField
        :label="t.intakeBody"
        :hint="format === 'csv' ? t.csvHint : format === 'json' ? t.jsonHint : t.txtHint"
        ><Field v-model="content" name="content" as="textarea" rows="6" required
      /></UiField>
      <label class="checkline"
        ><input v-model="scheduled" type="checkbox" />{{ t.intakeSchedule }}</label
      >
      <template v-if="scheduled">
        <UiField :label="t.name"><Field name="name" :maxlength="limit.name" required /></UiField>
        <div class="grid2">
          <UiField :label="t.when"><Field name="start" type="datetime-local" required /></UiField>
          <UiField :label="t.repeatDays"
            ><Field name="days" type="number" min="1" :max="limit.days" required
          /></UiField>
        </div>
      </template>
    </SaveForm>
    <section v-if="sources.length" class="panel">
      <div class="panel-head">
        <h3>{{ t.intakeSources }}</h3>
      </div>
      <UiItem
        v-for="s in sources"
        :key="s.id"
        :title="s.name"
        :meta="
          [
            t.intakeStatuses[s.status],
            s.imported + '/' + s.total,
            s.nextAt ? dateLabel(new Date(s.nextAt)) : null,
          ]
            .filter(Boolean)
            .join(' · ')
        "
      >
        <UiButton v-if="s.status === 'active'" danger :disabled="busy" @click="cancel(s)">{{
          t.cancel
        }}</UiButton>
      </UiItem>
    </section>
  </div>
</template>
