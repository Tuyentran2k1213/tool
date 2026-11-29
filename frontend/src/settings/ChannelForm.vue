<script setup lang="ts">
import { computed, ref } from 'vue'
import { Field } from 'vee-validate'
import { z } from 'zod'
import UiField from '../shared/UiField.vue'
import { t } from '../i18n/vi'
import { equal, request, safeUrl, type Account, type State } from '../api'
import {
  limit,
  read,
  required,
  reservedPublic,
  urlField,
  type FormValues,
  type SettingChange,
} from './model'
import { settingsText as m } from '../i18n/settings'
import KeyEditor from './KeyEditor.vue'
import SaveForm from './SaveForm.vue'
const props = defineProps<{ state: State; account?: Account; initialPlatform?: string }>()
const emit = defineEmits<{ saved: [] }>()
const pid = ref(props.account?.platform || props.initialPlatform || props.state.platforms[0]?.id || '')
const platform = computed(() => props.state.platforms.find((p) => p.id === pid.value))
const fields = computed(() => platform.value?.fields || [])
const publicFields = computed(() => fields.value.filter((f) => !f.secret && !reservedPublic.has(f.key)))
const publicValues = computed(() =>
  Object.fromEntries(
    Object.entries(props.account?.settings || {}).filter(([key]) => !reservedPublic.has(key)),
  ),
)
const styleChoices = computed(() => props.state.styles)
const initial = {
  name: props.account?.name || '',
  url: props.account?.url || '',
  style: props.account?.style || '',
}
const schema = z.object({ name: required(limit.name), url: urlField, style: z.string() })
const paused = ref(props.account?.settings.paused === 'yes')
const pub = ref<InstanceType<typeof KeyEditor>>(),
  sec = ref<InstanceType<typeof KeyEditor>>()
async function save(values: FormValues) {
  if (!platform.value) throw Error(t.choosePlatform)
  const settings: SettingChange = { ...pub.value?.readEdits(), paused: paused.value ? 'yes' : 'no' }
  const secrets = sec.value?.readEdits() || {}
  if (pid.value === 'telegram') {
    const kw = settings.replyKeyword
    if (kw && !/^\/[a-z0-9_]{1,32}$/i.test(kw)) throw Error(m.invalidReplyKeyword)
    if (secrets.webhookSecret && !/^[\w-]{16,256}$/.test(secrets.webhookSecret))
      throw Error(m.invalidWebhookSecret)
  }
  await request('accounts', {
    id: props.account?.id,
    platform: pid.value,
    name: read(values, 'name'),
    url: read(values, 'url'),
    style: read(values, 'style'),
    settings,
    secrets,
  })
  emit('saved')
}
</script>
<template>
  <SaveForm :schema="schema" :initial="initial" :save="save">
    <div class="grid2">
      <UiField :label="t.platform"
        ><select v-model="pid" :disabled="Boolean(account)">
          <option v-for="p in state.platforms" :value="p.id" :key="p.id">{{ p.name }}</option>
        </select></UiField
      >
      <UiField :label="t.accountName"><Field name="name" :maxlength="limit.name" required /></UiField>
    </div>
    <UiField :label="t.profileUrl" :hint="t.profileHint"><Field name="url" type="url" /></UiField>
    <UiField :label="t.style"
      ><Field as="select" name="style"
        ><option value="">{{ t.inheritStyle }}</option>
        <option
          v-if="account?.style && !styleChoices.some((s) => equal(s.id, account?.style))"
          :value="account.style"
        >
          {{ account.style }}
        </option>
        <option v-for="s in styleChoices" :key="s.id" :value="s.id">{{ s.name }}</option></Field
      ></UiField
    >
    <div v-if="pid.startsWith('facebook_')" class="actions">
      <a class="btn" href="https://www.facebook.com/login/" target="_blank" rel="noopener noreferrer">{{
        t.facebookLogin
      }}</a>
    </div>
    <label class="checkline"><input v-model="paused" type="checkbox" />{{ t.paused }}</label>
    <p v-if="platform?.guide" class="notice">
      {{ platform.guide }}
      <a v-if="safeUrl(platform.url)" :href="safeUrl(platform.url)" target="_blank" rel="noreferrer">{{
        t.providerGuide
      }}</a>
    </p>
    <KeyEditor
      :key="pid + '-public'"
      ref="pub"
      :fields="publicFields"
      :values="publicValues"
      :forbidden="reservedPublic"
    />
    <KeyEditor
      :key="pid + '-secret'"
      ref="sec"
      :fields="fields.filter((f) => f.secret)"
      :known="account?.secretKeys"
      secret
    />
  </SaveForm>
</template>
