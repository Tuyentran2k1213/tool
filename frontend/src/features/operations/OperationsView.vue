<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { equal, type State, type Session } from '../../api'
import { opsText as m } from '../../i18n/operations'
import { t, formatName } from '../../i18n/vi'
import { UI } from '../../limits'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
import UiEmpty from '../../shared/UiEmpty.vue'
import UiDialog from '../../shared/UiDialog.vue'
import UiStatus from '../../shared/UiStatus.vue'
import JobHistory from './JobHistory.vue'
import JobActionForm from './JobActionForm.vue'
import {
  JOB_STATUSES,
  fetchOperations,
  supportsAction,
  timeLabel,
  type Operation,
  type JobAction,
} from './model'
const props = defineProps<{
  state: State
  session: Session
  initialStatus?: string
  initialAccount?: string
}>()
const status = ref(props.initialStatus || ''),
  accountId = ref(props.initialAccount || ''),
  cursors = ref(['']),
  expanded = ref(''),
  notice = ref('')
const choice = ref<{ job: Operation; action: JobAction } | null>(null)
const role = computed(() => props.session.workspace?.role)
const scope = computed(() => ['workspace', props.session.workspace!.id, props.session.user!.id])
const cursor = computed(() => cursors.value.at(-1) || '')
const query = useQuery({
  queryKey: computed(() => [...scope.value, 'operations', status.value, accountId.value, cursor.value]),
  queryFn: () => fetchOperations(status.value, accountId.value, cursor.value),
  refetchInterval: UI.refreshDeviceMs,
  retry: false,
})
const client = useQueryClient()
watch(
  [status, accountId],
  () => {
    cursors.value = ['']
    expanded.value = ''
    choice.value = null
    notice.value = ''
  },
  { flush: 'sync' },
)
function account(job: Operation) {
  return props.state.accounts.find((a) => equal(a.id, job.accountId))
}
function channelName(job: Operation) {
  return account(job)?.name || t.unknownAccount
}
function platformLabel(id: string) {
  return props.state.platforms.find((p) => p.id === id)?.name || id
}
function changePage(next: boolean) {
  const token = query.data.value?.nextCursor
  if (next && token) cursors.value = [...cursors.value, token]
  else if (!next && cursors.value.length > 1) cursors.value = cursors.value.slice(0, -1)
  expanded.value = ''
  choice.value = null
  notice.value = ''
}
async function saved(conflict = false) {
  choice.value = null
  notice.value = conflict ? m.changed : m.success
  await client.invalidateQueries({ queryKey: scope.value })
}
function toggle(id: string) {
  expanded.value = expanded.value === id ? '' : id
}
</script>
<template>
  <header class="page-head">
    <div>
      <h1>{{ m.title }}</h1>
      <p>{{ m.intro }}</p>
    </div>
    <UiButton icon="clock" :disabled="query.isFetching.value" @click="query.refetch()">{{
      t.refresh
    }}</UiButton>
  </header>
  <div class="filters op-filters">
    <UiField :label="m.state"
      ><select v-model="status">
        <option value="">{{ t.all }}</option>
        <option v-for="s in JOB_STATUSES" :key="s" :value="s">{{ t.status[s] }}</option>
      </select></UiField
    ><UiField :label="t.account"
      ><select v-model="accountId">
        <option value="">{{ t.all }}</option>
        <option v-for="a in state.accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
      </select></UiField
    >
  </div>
  <p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <p v-if="query.isPending.value" role="status">{{ t.loading }}</p>
  <div v-else-if="query.error.value" role="alert" class="form-error">
    {{ query.error.value.message }} <UiButton @click="query.refetch()">{{ t.retry }}</UiButton>
  </div>
  <section v-else class="panel">
    <UiEmpty
      v-if="!query.data.value?.items.length"
      icon="operations"
      :title="m.empty"
      :desc="m.emptyHint"
    />
    <article v-for="job in query.data.value?.items" :key="job.id" class="op-item">
      <div class="op-summary">
        <div class="list-main">
          <strong>{{ job.title || formatName(job.format) }}</strong><small
            >{{ channelName(job) }} · {{ platformLabel(job.platform) }} ·
            {{ formatName(job.format) }}</small
          >
        </div>
        <UiStatus :value="job.status" /><UiButton
          :aria-expanded="expanded === job.id"
          :aria-controls="'op-' + job.id"
          @click="toggle(job.id)"
          >{{ m.details }}</UiButton
        >
      </div>
      <div v-if="expanded === job.id" :id="'op-' + job.id" class="op-details stack">
        <dl class="op-metadata">
          <template
            v-for="prop in [
              { label: m.attempts, value: job.attempts },
              { label: m.due, value: timeLabel(job.scheduledAt) },
              {
                label: m.nextAt,
                value: ['scheduled', 'sending'].includes(job.status) ? timeLabel(job.nextAt) : m.noDate,
              },
              { label: m.updated, value: timeLabel(job.updatedAt) },
              { label: t.mode, value: job.mode === 'api' ? t.api : t.manual },
            ]"
            :key="prop.label"
            ><div>
              <dt>{{ prop.label }}</dt>
              <dd>{{ prop.value }}</dd>
            </div></template
          >
          <div v-if="job.remoteId">
            <dt>{{ m.remoteId }}</dt>
            <dd>{{ job.remoteId }}</dd>
          </div>
        </dl>
        <p v-if="job.committed" class="notice">{{ m.committed }}</p>
        <p v-if="job.detail">{{ job.detail }}</p>
        <div class="actions">
          <UiButton
            v-for="action in (['reconcile', 'retry', 'cancel'] as const).filter((a) =>
              supportsAction(job, a),
            )"
            :key="action"
            :primary="action === 'reconcile'"
            :danger="action === 'cancel'"
            @click="choice = { job, action }"
            >{{ m[action] }}</UiButton
          >
        </div>
        <JobHistory
          :id="job.id"
          :revision="job.revision"
          :space="session.workspace!.id"
          :user="session.user!.id"
        />
      </div>
    </article>
  </section>
  <div v-if="cursors.length > 1 || query.data.value?.nextCursor" class="between wrap">
    <small>{{ m.page }} {{ cursors.length }}</small>
    <div class="actions">
      <UiButton :disabled="cursors.length === 1" @click="changePage(false)">{{
        m.previous
      }}</UiButton><UiButton
        :disabled="!query.data.value?.nextCursor || query.isFetching.value"
        @click="changePage(true)"
        >{{ m.next }}</UiButton
      >
    </div>
  </div>
  <UiDialog v-if="choice" :title="m[choice.action]" @close="choice = null"
    ><JobActionForm
      :id="choice.job.id"
      :action="choice.action"
      :revision="choice.job.revision"
      :title="choice.job.title"
      :account-name="channelName(choice.job)"
      :account-url="account(choice.job)?.url"
      :admin="role === 'admin' || role === 'owner'"
      @saved="saved()"
      @conflict="saved(true)"
      @close="choice = null"
  /></UiDialog>
</template>
<style scoped>
.op-item + .op-item {
  border-top: 1px solid var(--line);
}
.op-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 16px 20px;
}
.op-summary .list-main {
  min-width: min(13rem, 100%);
}
.op-details {
  border-top: 1px solid var(--line);
  padding: 18px 20px;
  background: #fafcf8;
  overflow-wrap: anywhere;
}
.op-metadata {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(145px, 100%), 1fr));
  gap: 12px;
  margin: 0;
}
.op-metadata dt {
  font-size: 0.83rem;
  color: var(--muted);
}
.op-metadata dd {
  margin: 2px 0 0;
  font-weight: 600;
  font-size: 0.92rem;
}
.op-filters {
  align-items: flex-end;
}
.op-filters select {
  width: 100%;
}
</style>
