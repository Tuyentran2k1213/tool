<script setup lang="ts">
import { ref } from 'vue'
import { Field } from 'vee-validate'
import { z } from 'zod'
import UiField from '../shared/UiField.vue'
import { request, safeUrl, type Platform, type State } from '../api'
import { t } from '../i18n/vi'
import { limit, read, required, formats, accountOnlyKeys, type FormValues } from './model'
import { settingsText as m } from '../i18n/settings'
import SaveForm from './SaveForm.vue'
import KeyEditor from './KeyEditor.vue'
const props = defineProps<{
  mode: 'config' | 'style' | 'platform'
  state: State
  platform?: Platform
  style?: State['styles'][number]
}>()
const emit = defineEmits<{ saved: [] }>()
const secret = ref<InstanceType<typeof KeyEditor>>()
const choice = ref<string[]>(['text'])
const config = props.state.configs.find((c) => c.platform === props.platform?.id)
const initial =
  props.mode === 'style'
    ? { name: props.style?.name || '', body: props.style?.body || '{body}' }
    : props.mode === 'platform'
      ? { name: '' }
      : { style: config?.style || '' }
const schema =
  props.mode === 'style'
    ? z.object({ name: required(limit.name), body: required(limit.body) })
    : props.mode === 'platform'
      ? z.object({ name: required(limit.platform) })
      : z.object({ style: z.string() })
const appKeys = [
  { key: 'clientId', label: 'Client ID' },
  { key: 'clientSecret', label: 'Client secret' },
]
async function save(v: FormValues) {
  if (props.mode === 'config')
    await request('configs', {
      platform: props.platform?.id,
      style: read(v, 'style'),
      secrets: secret.value?.readEdits() || {},
    })
  else if (props.mode === 'style')
    await request('styles', { id: props.style?.id, name: read(v, 'name'), body: read(v, 'body') })
  else {
    if (!choice.value.length) throw Error(m.needFormat)
    await request('platforms', { name: read(v, 'name'), formats: choice.value })
  }
  emit('saved')
}
</script>
<template>
  <SaveForm :schema="schema" :save="save" :initial="initial">
    <template v-if="mode === 'config' && platform">
      <p class="notice">
        {{ platform.guide }}
        <a
          v-if="safeUrl(platform.url)"
          :href="safeUrl(platform.url)"
          rel="noreferrer"
          target="_blank"
          >{{ t.providerGuide }}</a
        >
      </p>
      <UiField :label="t.defaultStyle"
        ><Field name="style" as="select"
          ><option value="">{{ t.noStyle }}</option>
          <option v-for="s in state.styles" :key="s.id" :value="s.id">{{ s.name }}</option></Field
        ></UiField
      >
      <KeyEditor
        ref="secret"
        :fields="appKeys"
        :known="config?.secretKeys"
        :forbidden="accountOnlyKeys"
        secret
      />
    </template>
    <template v-if="mode === 'style'">
      <UiField :label="t.name"><Field name="name" required :maxlength="limit.name" /></UiField>
      <UiField :label="t.styleBody" :hint="t.styleHint"
        ><Field name="body" as="textarea" rows="5" required :maxlength="limit.body"
      /></UiField>
    </template>
    <template v-if="mode === 'platform'">
      <p class="notice">{{ t.customHint }}</p>
      <UiField :label="t.name"><Field name="name" required :maxlength="limit.platform" /></UiField>
      <fieldset class="subform">
        <legend>{{ t.format }}</legend>
        <div class="grid2">
          <label v-for="[id, name] in formats(state)" :key="id" class="checkline"
            ><input v-model="choice" type="checkbox" :value="id" />{{ name }}</label
          >
        </div>
      </fieldset>
    </template>
  </SaveForm>
</template>
