<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import UiButton from '../shared/UiButton.vue'
import UiDialog from '../shared/UiDialog.vue'
import UiItem from '../shared/UiItem.vue'
import UiEmpty from '../shared/UiEmpty.vue'
import {
  dateLabel,
  equal,
  request,
  type Account,
  type Device,
  type Platform,
  type Post,
  type Session,
  type State,
  type User,
} from '../api'
import { t, formatName } from '../i18n/vi'
import { errorText, oauthPlatforms, roleLabel } from './model'
import type { SettingsPage } from '../shared/view'
import AccessForm from './AccessForm.vue'
import ChannelForm from './ChannelForm.vue'
import PreferencesForm from './PreferencesForm.vue'
import RulesPanel from './RulesPanel.vue'

type Modal =
  | { type: 'account'; account?: Account; initialPlatform?: string }
  | { type: 'style'; style?: State['styles'][number] }
  | { type: 'config'; platform: Platform }
  | { type: 'device'; device?: Device }
  | { type: 'invite' | 'platform' }
const props = defineProps<{ state: State; session: Session; page: SettingsPage }>()
const emit = defineEmits<{ refresh: []; compose: []; 'open-post': [post: Post] }>()
const active = ref<Modal | null>(null),
  error = ref(''),
  busy = ref(false),
  filter = ref('')
const admin = computed(() => ['owner', 'admin'].includes(props.session.workspace?.role || ''))
const accountList = computed(() =>
  props.state.accounts.filter((a) => !filter.value || a.platform === filter.value),
)
const platformName = (id: string) => props.state.platforms.find((p) => p.id === id)?.name || id
const configKeys = (id: string) =>
  props.state.configs.find((s) => s.platform === id)?.secretKeys.length || 0
const primaryLabel = computed(
  () =>
    ({
      accounts: t.newAccount,
      styles: t.newStyle,
      members: t.invite,
      devices: t.pair,
      configs: t.custom,
      rules: t.newPost,
    })[props.page],
)
const title = computed(() => {
  const selected = active.value
  if (!selected) return ''
  switch (selected.type) {
    case 'account':
      return selected.account ? t.settings + ' · ' + selected.account.name : t.newAccount
    case 'config':
      return selected.platform.name + ' · ' + t.appKeys
    case 'invite':
      return t.invite
    case 'device':
      return selected.device ? t.editDevice : t.pair
    case 'style':
      return selected.style ? t.edit + ' · ' + selected.style.name : t.newStyle
    case 'platform':
      return t.custom
    default:
      return ''
  }
})
function primary() {
  if (props.page === 'rules') {
    emit('compose')
    return
  }
  const routes = {
    accounts: 'account',
    styles: 'style',
    members: 'invite',
    devices: 'device',
    configs: 'platform',
  } as const
  active.value = { type: routes[props.page] }
}
function complete() {
  active.value = null
  emit('refresh')
}
function editTelegram(account?: Account) {
  active.value = { type: 'account', account, initialPlatform: 'telegram' }
}
function memberRemovable(mb: User) {
  return (
    admin.value &&
    !equal(mb.id, props.session.user?.id) &&
    mb.role !== 'owner' &&
    (props.session.workspace?.role === 'owner' || mb.role !== 'admin')
  )
}
function accountMeta(a: Account) {
  const inherited = props.state.configs.find((c) => c.platform === a.platform)?.style
  const style = props.state.styles.find((s) => equal(s.id, a.style || inherited))?.name
  return [platformName(a.platform), style, a.settings.paused === 'yes' ? t.paused : null]
    .filter(Boolean)
    .join(' · ')
}
function deviceMeta(d: Device) {
  const names = (d.accountIds || [])
    .map((id) => props.state.accounts.find((a) => equal(a.id, id))?.name)
    .filter(Boolean)
  return [
    d.platform,
    d.openClawVersion && 'OpenClaw ' + d.openClawVersion,
    d.lastSeen ? t.lastSeen + ' ' + dateLabel(new Date(d.lastSeen)) : t.never,
    ...names,
  ]
    .filter(Boolean)
    .join(' · ')
}
async function mutate(question: string, send: () => Promise<unknown>) {
  if (busy.value || !window.confirm(question)) return
  busy.value = true
  error.value = ''
  try {
    await send()
    emit('refresh')
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}
watch([() => props.page, () => props.session.workspace?.id], () => {
  active.value = null
  error.value = ''
  filter.value = ''
})
</script>
<template>
  <header class="page-head">
    <div>
      <h1>{{ t[page] }}</h1>
      <p>{{ t.description[page] }}</p>
    </div>
    <UiButton v-if="admin || page === 'rules'" primary icon="plus" @click="primary">{{
      primaryLabel
    }}</UiButton>
  </header>
  <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  <section v-if="page === 'accounts'" class="panel">
    <div v-if="state.accounts.length > 1" class="panel-head">
      <label class="field"
        ><span>{{ t.platform }}</span
        ><select v-model="filter">
          <option value="">{{ t.all }}</option>
          <option
            v-for="pid in [...new Set(state.accounts.map((a) => a.platform))]"
            :key="pid"
            :value="pid"
          >
            {{ platformName(pid) }}
          </option>
        </select></label
      >
    </div>
    <UiEmpty
      v-if="!state.accounts.length"
      icon="accounts"
      :title="t.emptyChannels"
      :desc="t.emptyChannelsHint"
    />
    <UiItem v-for="a in accountList" :key="a.id" icon="accounts" :title="a.name" :meta="accountMeta(a)">
      <UiButton v-if="admin" @click="active = { type: 'account', account: a }">{{
        t.settings
      }}</UiButton>
      <a
        v-if="admin && oauthPlatforms.has(a.platform)"
        class="btn"
        :href="'/api/oauth/start?account=' + encodeURIComponent(String(a.id))"
        >{{ t.useOAuth }}</a
      >
    </UiItem>
  </section>
  <section v-if="page === 'styles'" class="panel">
    <UiEmpty
      v-if="!state.styles.length"
      icon="styles"
      :title="t.emptyStyles"
      :desc="t.emptyStylesHint"
    />
    <UiItem v-for="s in state.styles" :key="s.id" icon="styles" :title="s.name" :meta="s.body"
      ><UiButton v-if="admin" @click="active = { type: 'style', style: s }">{{
        t.edit
      }}</UiButton></UiItem
    >
  </section>
  <section v-if="page === 'configs'" class="panel">
    <UiItem
      v-for="p in state.platforms"
      :key="p.id"
      icon="configs"
      :title="p.name"
      :meta="p.formats.map((f) => (typeof f === 'string' ? formatName(f) : f.name)).join(' · ')"
    >
      <small>{{ configKeys(p.id) ? configKeys(p.id) + ' ' + t.appKeys : t.noKeys }}</small><UiButton
        v-if="admin"
        @click="active = { type: 'config', platform: p }"
        >{{ t.settings }}</UiButton
      >
    </UiItem>
  </section>
  <section v-if="page === 'members'" class="panel">
    <UiItem
      v-for="person in state.members"
      :key="person.id"
      icon="members"
      :title="person.name"
      :meta="person.email"
    >
      <span class="pill">{{ roleLabel(person.role) }}</span>
      <UiButton
        v-if="memberRemovable(person)"
        danger
        :disabled="busy"
        @click="mutate(t.removeMemberAsk, () => request('members/remove', { id: person.id }))"
        >{{ t.removeMember }}</UiButton
      >
    </UiItem>
  </section>
  <template v-if="page === 'devices'">
    <section class="panel">
      <UiEmpty
        v-if="!state.devices.length"
        icon="devices"
        :title="t.emptyDevices"
        :desc="t.emptyDevicesHint"
      />
      <UiItem
        v-for="d in state.devices"
        :key="d.id"
        icon="devices"
        :title="d.name"
        :meta="deviceMeta(d)"
      >
        <span class="pill" :class="{ good: d.online, warn: d.pending }">{{
          d.online ? t.online : d.pending ? t.pendingDevice : t.offline
        }}</span>
        <UiButton v-if="admin" @click="active = { type: 'device', device: d }">{{
          t.editDevice
        }}</UiButton>
        <UiButton
          v-if="admin"
          danger
          :disabled="busy"
          @click="mutate(t.revokeAsk, () => request('devices/' + d.id, undefined, 'DELETE'))"
          >{{ t.revoke }}</UiButton
        >
      </UiItem>
    </section>
    <small>{{ t.heartbeat }}</small>
  </template>
  <RulesPanel
    v-if="page === 'rules'"
    :state="state"
    :session="session"
    :admin="admin"
    @edit-account="editTelegram"
    @open-post="emit('open-post', $event)"
  />
  <UiDialog v-if="active" :title="title" @close="active = null">
    <ChannelForm
      v-if="active.type === 'account'"
      :state="state"
      :account="active.account"
      :initial-platform="active.initialPlatform"
      @saved="complete"
    />
    <PreferencesForm
      v-if="active.type === 'config'"
      mode="config"
      :state="state"
      :platform="active.platform"
      @saved="complete"
    />
    <PreferencesForm
      v-if="active.type === 'platform'"
      mode="platform"
      :state="state"
      @saved="complete"
    />
    <PreferencesForm
      v-if="active.type === 'style'"
      mode="style"
      :state="state"
      :style="active.style"
      @saved="complete"
    />
    <AccessForm
      v-if="active.type === 'invite'"
      :state="state"
      mode="invite"
      @refresh="emit('refresh')"
      @saved="complete"
    />
    <AccessForm
      v-if="active.type === 'device'"
      :state="state"
      mode="device"
      :device="active.device"
      @refresh="emit('refresh')"
      @saved="complete"
    />
  </UiDialog>
</template>
