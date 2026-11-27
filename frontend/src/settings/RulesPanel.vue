<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '../shared/UiButton.vue'
import UiItem from '../shared/UiItem.vue'
import UiEmpty from '../shared/UiEmpty.vue'
import UiStatus from '../shared/UiStatus.vue'
import { dateLabel, equal, request, type Account, type Post, type Session, type State } from '../api'
import { t } from '../i18n/vi'
import { errorText } from './model'
import { settingsText as m } from '../i18n/settings'
import CopyValue from './CopyValue.vue'
const props = defineProps<{ state: State; session: Session; admin: boolean }>()
const emit = defineEmits<{ 'edit-account': [account?: Account]; 'open-post': [post: Post] }>()
const accounts = computed(() => props.state.accounts.filter((a) => a.platform === 'telegram'))
const replies = computed(() =>
  props.state.posts.filter((p) => p.targets.some((j) => ['comment', 'reply'].includes(j.format))),
)
const origin = location.origin
const expanded = ref(''),
  busy = ref(false),
  message = ref(''),
  error = ref('')
const url = (account: Account) =>
  origin +
  '/hooks/telegram/' +
  encodeURIComponent(String(props.session.workspace?.id || '')) +
  '/' +
  encodeURIComponent(String(account.id))
function inspect(account: Account) {
  expanded.value = expanded.value === String(account.id) ? '' : String(account.id)
  message.value = ''
  error.value = ''
}
function ready(a: Account) {
  return (
    props.admin &&
    origin.startsWith('https:') &&
    ['botToken', 'webhookSecret'].every((key) => a.secretKeys.includes(key))
  )
}
async function register(a: Account) {
  if (!ready(a) || busy.value || !window.confirm(m.webhookConfirm)) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await request('telegram/webhook', { accountId: a.id })
    message.value = m.webhookSaved
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section class="panel">
    <div class="panel-head">
      <div>
        <h2>{{ t.ruleKeys }}</h2>
        <p class="muted">{{ t.ruleHelp }}</p>
      </div>
    </div>
    <div v-for="a in accounts" :key="a.id">
      <UiItem
        :title="a.name"
        icon="rules"
        :meta="a.settings.replyKeyword ? m.activeRule + ' · ' + a.settings.replyKeyword : m.unsetRule"
      >
        <UiButton @click="inspect(a)">{{ m.webhook }}</UiButton>
        <UiButton v-if="admin" @click="emit('edit-account', a)">{{ t.settings }}</UiButton>
      </UiItem>
      <section v-if="expanded === String(a.id)" class="subform stack">
        <p>{{ m.webhookHelp }}</p>
        <CopyValue :value="url(a)" />
        <p v-if="!origin.startsWith('https:')" class="hint">{{ m.requiresHttps }}</p>
        <p v-if="error" role="alert" class="form-error">{{ error }}</p>
        <p v-if="message" role="status" class="notice">{{ message }}</p>
        <div v-if="admin">
          <UiButton primary :disabled="!ready(a) || busy" @click="register(a)">{{
            busy ? t.loading : m.registerWebhook
          }}</UiButton>
        </div>
      </section>
    </div>
    <div v-if="!accounts.length && admin" class="pad">
      <UiButton @click="emit('edit-account')">{{ t.newAccount }}</UiButton>
    </div>
  </section>
  <section v-if="state.replyJobs?.length" class="panel">
    <div class="panel-head">
      <h2>{{ t.autoReplies }}</h2>
    </div>
    <UiItem
      v-for="job in state.replyJobs"
      :key="job.id"
      :title="state.accounts.find((a) => equal(a.id, job.accountId))?.name || t.unknownAccount"
      :meta="job.body"
      ><UiStatus :value="job.status"
    /></UiItem>
  </section>
  <section class="panel">
    <div class="panel-head">
      <h2>{{ t.posts }}</h2>
    </div>
    <UiEmpty v-if="!replies.length" icon="rules" :title="t.inboxEmpty" :desc="t.inboxHint" />
    <UiItem
      v-for="post in replies"
      :key="post.id"
      :title="post.title"
      :meta="post.scheduledAt ? dateLabel(new Date(post.scheduledAt)) : t.draft"
    >
      <UiButton @click="emit('open-post', post)">{{ t.details }}</UiButton>
    </UiItem>
  </section>
</template>
