<script setup lang="ts">
import { computed, ref } from 'vue'
import { Field } from 'vee-validate'
import { z } from 'zod'
import UiField from '../shared/UiField.vue'
import { dateLabel, request, type Device, type State } from '../api'
import { t } from '../i18n/vi'
import { limit, read, required, asIds, type FormValues } from './model'
import { settingsText as m } from '../i18n/settings'
import CopyValue from './CopyValue.vue'
import SaveForm from './SaveForm.vue'
const props = defineProps<{ mode: 'invite' | 'device'; state: State; device?: Device }>()
const emit = defineEmits<{ saved: []; refresh: [] }>()
const os = ref<'windows' | 'unix'>(
    (props.device?.platform && props.device.platform !== 'windows') ||
      props.device?.installRoot?.startsWith('/')
      ? 'unix'
      : 'windows',
  ),
  expires = ref(''),
  inviteUrl = ref('')
const commands = ref<{ windows: string; unix: string } | null>(null)
const installRoot = ref('')
const customOS = computed(() => {
  const root = props.device?.installRoot || installRoot.value.trim()
  return root ? (root.startsWith('/') ? 'unix' : 'windows') : null
})
const accountIds = ref(asIds(props.device?.accountIds)),
  openClaw = ref(false),
  browser = ref(false)
const initial =
  props.mode === 'invite' ? { email: '', role: 'editor' } : { name: props.device?.name || '' }
const schema =
  props.mode === 'invite'
    ? z.object({
        email: z.string().trim().email(t.email),
        role: z.enum(['admin', 'editor'], { message: m.invalidRole }),
      })
    : z.object({ name: props.device ? z.string() : required(limit.device) })
const output = computed(() => commands.value?.[os.value] || inviteUrl.value)
const deviceCommand = ref<'configure-browser' | 'run' | 'setup-openclaw'>('configure-browser')
const localCommand = computed(() => {
  const id = String(props.device?.id || '')
  if (!/^[a-f0-9-]{36}$/.test(id)) return ''
  const dirs = props.device?.directories
  if (!dirs) return ''
  return os.value === 'windows'
    ? '& (Join-Path ' + dirs.windows + " 'kenh-agent.exe') " + deviceCommand.value
    : dirs.unix + '/kenh-agent ' + deviceCommand.value
})
async function save(v: FormValues) {
  if (props.mode === 'invite') {
    const r = await request<{ token: string; expiresAt: string }>('members', {
      email: v.email,
      role: v.role,
    })
    const url = new URL(location.href)
    url.hash = 'invite=' + encodeURIComponent(r.token)
    inviteUrl.value = url.href
    expires.value = r.expiresAt
  } else if (props.device) {
    await request('devices/' + props.device.id, { accountIds: accountIds.value }, 'PATCH')
    emit('saved')
  } else {
    if (customOS.value) os.value = customOS.value
    const r = await request<{ windows: string; unix: string; expiresAt: string }>('devices/pair', {
      name: read(v, 'name'),
      accountIds: accountIds.value,
      ...(installRoot.value.trim() ? { installRoot: installRoot.value.trim() } : {}),
      installOpenClaw: openClaw.value,
      ...(browser.value ? { configureBrowser: true } : {}),
    })
    commands.value = { windows: r.windows, unix: r.unix }
    expires.value = r.expiresAt
    emit('refresh')
  }
}
</script>
<template>
  <div v-if="output" class="stack">
    <p>{{ commands ? t.pairHelp2 : t.inviteHint }}</p>
    <div v-if="commands && !customOS" class="seg">
      <button type="button" :class="{ active: os === 'windows' }" @click="os = 'windows'">
        {{ t.windows }}
      </button>
      <button type="button" :class="{ active: os === 'unix' }" @click="os = 'unix'">
        {{ t.unix }}
      </button>
    </div>
    <CopyValue :value="output" /><small
      >{{ t.expired }} · {{ dateLabel(new Date(expires)) }} {{ commands ? t.deviceAuth : '' }}</small
    >
  </div>
  <SaveForm
    v-else
    :initial="initial"
    :schema="schema"
    :save="save"
    :label="mode === 'invite' ? t.invite : device ? t.save : t.pair"
  >
    <template v-if="mode === 'invite'">
      <UiField :label="t.email"><Field name="email" type="email" required /></UiField>
      <UiField :label="t.role" :hint="m.roleHint"
        ><Field name="role" as="select"
          ><option value="editor">{{ t.editor }}</option>
          <option value="admin">{{ t.admin }}</option></Field
        ></UiField
      >
    </template>
    <template v-else>
      <details v-if="device && localCommand">
        <summary>{{ m.localCommands }}</summary>
        <UiField :label="m.system"
          ><select v-model="os" :disabled="Boolean(customOS)">
            <option value="windows">{{ t.windows }}</option>
            <option value="unix">{{ t.unix }}</option>
          </select></UiField
        >
        <UiField :label="m.command"
          ><select v-model="deviceCommand">
            <option value="configure-browser">{{ m.mapChrome }}</option>
            <option value="run">{{ m.monitor }}</option>
            <option value="setup-openclaw">{{ t.claw }}</option>
          </select></UiField
        >
        <CopyValue :value="localCommand" />
      </details>
      <UiField v-if="!device" :label="t.name"
        ><Field name="name" required :maxlength="limit.device"
      /></UiField>
      <UiField v-if="!device" :label="m.installRoot" :hint="m.installRootHelp">
        <input v-model="installRoot" name="installRoot" maxlength="200" />
      </UiField>
      <p v-if="device?.installRoot" class="hint">{{ m.installRoot }} · {{ device.installRoot }}</p>
      <fieldset class="subform stack">
        <legend>{{ t.selectAccounts }}</legend>
        <p class="hint">{{ t.pairEmpty }}</p>
        <label v-for="a in state.accounts" :key="a.id" class="checkline"
          ><input v-model="accountIds" type="checkbox" :value="String(a.id)" />{{ a.name }}</label
        >
      </fieldset>
      <label v-if="!device" class="checkline"
        ><input v-model="browser" type="checkbox" />{{ m.chromeHandoff }}</label
      >
      <label v-if="!device" class="checkline"
        ><input v-model="openClaw" type="checkbox" />{{ t.claw }}</label
      >
      <div v-if="!device" class="stack">
        <small>{{ m.toolLocation }}</small>
        <a
          href="https://github.com/Tuyentran2k1213/tool/blob/main/docs/QWEN4.md"
          target="_blank"
          rel="noreferrer"
          >{{ m.qwenLocation }}</a
        >
      </div>
    </template>
  </SaveForm>
</template>
