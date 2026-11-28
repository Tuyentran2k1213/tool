<script setup lang="ts">
import { ref, computed } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { request, type State, type Session } from '../../api'
import { t, formatName } from '../../i18n/vi'
import { p } from '../../i18n/planner'
import { UI } from '../../limits'
import UiDialog from '../../shared/UiDialog.vue'
import UiButton from '../../shared/UiButton.vue'
import UiEmpty from '../../shared/UiEmpty.vue'
import UiItem from '../../shared/UiItem.vue'
import RunReview from '../automation/RunReview.vue'
import type { Run } from '../automation/model'
import RuleForm from './RuleForm.vue'
import { stamp, ticket, type Rule, type Draft, type PlanState } from './model'
const props = defineProps<{ state: State; session: Session }>()
defineEmits<{ setup: [] }>()
const admin = computed(() => ['admin', 'owner'].includes(props.session.workspace!.role))
const scope = ['workspace', props.session.workspace!.id, props.session.user!.id]
const query = useQuery({
  queryKey: [...scope, 'planner'],
  queryFn: ({ signal }) => request<PlanState>('planner', undefined, undefined, signal),
  refetchInterval: UI.refreshDeviceMs,
  retry: false,
})
const data = computed(() => query.data.value),
  cache = useQueryClient()
const filter = ref(''),
  selection = ref<Draft[]>([]),
  notice = ref('')
type Modal =
  | { kind: 'rule'; rule?: Rule }
  | { kind: 'review'; draft: Draft; run: Run }
  | { kind: 'batch'; drafts: Draft[] }
const modal = ref<Modal | null>(null)
const visible = computed(() =>
  (data.value?.drafts || [])
    .filter((d) => !filter.value || d.recipeId === filter.value)
    .sort((a, b) => (a.plannedAt || Infinity) - (b.plannedAt || Infinity)),
)
const days = computed(() => {
  const groups = new Map<string, PlanState['agenda']>()
  for (const slot of data.value?.agenda || []) {
    if (filter.value && slot.recipeId !== filter.value) continue
    const items = groups.get(slot.day) || []
    items.push(slot)
    groups.set(slot.day, items)
  }
  return [...groups]
})
const targetNames = (d: Draft) =>
  d.targets
    ?.map(
      (t) =>
        (props.state.accounts.find((a) => String(a.id) === String(t.accountId))?.name ||
          String(t.accountId)) +
        ' · ' +
        formatName(t.format || 'text'),
    )
    .join(' / ')
async function saved() {
  modal.value = null
  selection.value = []
  notice.value = p.success
  await cache.invalidateQueries({ queryKey: ['workspace', props.session.workspace!.id] })
}
function toggle(d: Draft) {
  const old = selection.value.find((s) => s.id === d.id)
  if (old) selection.value = selection.value.filter((s) => s.id !== d.id)
  else if (selection.value.length < 30) selection.value = [...selection.value, d]
  else notice.value = p.pickLimit
}
const detail = useMutation({
  mutationFn: (draft: Draft) => request<Run>('planner/items/' + encodeURIComponent(draft.id)),
  onSuccess: (run, draft) => {
    modal.value = { kind: 'review', run, draft }
  },
})
const batch = useMutation({
  mutationFn: (drafts: Draft[]) => request('automation/plan-approve', { items: drafts.map(ticket) }),
  onSuccess: saved,
})
function openBatch() {
  batch.reset()
  modal.value = { kind: 'batch', drafts: [...selection.value] }
}
const canAdd = computed(() =>
  data.value?.recipes.some((r) => !data.value?.rules.some((s) => s.recipeId === r.id)),
)
</script>
<template>
  <header class="page-head">
    <div>
      <h1>{{ t.planner }}</h1>
      <p>
        {{ p.intro }}
        <a
          href="https://github.com/Tuyentran2k1213/tool/blob/main/docs/PLANNER.md"
          target="_blank"
          rel="noreferrer"
          >{{ p.sourceGuide }}</a
        >
      </p>
    </div>
    <div class="actions">
      <UiButton @click="query.refetch()">{{ t.refresh }}</UiButton><UiButton
        v-if="admin && canAdd"
        primary
        icon="plus"
        @click="modal = { kind: 'rule' }"
        >{{ p.newRule }}</UiButton
      >
    </div>
  </header>
  <p v-if="query.isPending.value">{{ t.loading }}</p>
  <p v-if="query.error.value" class="form-error" role="alert">{{ query.error.value.message }}</p>
  <p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <template v-if="data">
    <section class="panel">
      <div class="panel-head">
        <h2>{{ p.subjects }}</h2>
      </div>
      <UiEmpty v-if="!data.rules.length" icon="planner" :title="p.noTopic" :desc="p.setupHint"
        ><UiButton @click="$emit('setup')">{{ p.setup }}</UiButton></UiEmpty
      >
      <UiItem
        v-for="r in data.rules"
        :key="r.recipeId"
        :title="r.topic"
        :meta="
          [
            r.keywords.join(', ') || p.any,
            r.times.join(' / '),
            r.maxHours + ' ' + p.hourUnit,
            p.reviewer +
              ' · ' +
              (state.members.find((m) => String(m.id) === r.reviewerId)?.name || t.unknownAccount),
          ].join(' · ')
        "
        ><span v-if="!r.active" class="pill">{{ p.paused }}</span
        ><UiButton v-if="admin" @click="modal = { kind: 'rule', rule: r }">{{
          t.edit
        }}</UiButton></UiItem
      >
    </section>
    <section class="panel">
      <div class="panel-head between wrap">
        <h2>{{ p.drafts }} ({{ visible.length }})</h2>
        <div class="actions">
          <select :aria-label="p.filters" v-model="filter" @change="selection = []">
            <option value="">{{ p.all }}</option>
            <option v-for="r in data.rules" :key="r.recipeId" :value="r.recipeId">
              {{ r.topic }}
            </option></select
          ><UiButton v-if="selection.length" primary @click="openBatch"
            >{{ p.selected }} ({{ selection.length }})</UiButton
          >
        </div>
      </div>
      <UiEmpty v-if="!visible.length" icon="library" :title="p.empty" :desc="p.sourceHint" />
      <p v-if="detail.error.value" class="form-error">{{ detail.error.value.message }}</p>
      <article v-for="d in visible" :key="d.id" class="entry">
        <input
          v-if="d.plannedAt && d.reviewerId === String(session.user!.id)"
          type="checkbox"
          :checked="selection.some((s) => s.id === d.id)"
          :aria-label="p.pick + ' ' + d.title"
          @change="toggle(d)"
        />
        <div class="main-entry">
          <small>{{ d.topic }} · {{ p.sourceTime }} {{ stamp(d.publishedAt) }}</small>
          <h3>{{ d.title }}</h3>
          <small>{{ targetNames(d) }}</small>
        </div>
        <div>
          <strong>{{ d.plannedAt ? stamp(d.plannedAt) : p[d.reason] }}</strong><small
            v-if="d.plannedAt"
            >{{ p.ready }}</small
          >
        </div>
        <UiButton :disabled="detail.isPending.value" @click="detail.mutate(d)">{{ p.read }}</UiButton>
      </article>
    </section>
    <section v-if="days.length" class="panel">
      <div class="panel-head">
        <h2>{{ p.agenda }}</h2>
      </div>
      <details v-for="([day, group], i) in days" :key="day" :open="i === 0" class="day">
        <summary>{{ day.split('-').reverse().join('/') }} · {{ group.length }}</summary>
        <UiItem
          v-for="slot in group"
          :key="slot.recipeId + slot.at"
          :title="slot.title || p.openSlot"
          :meta="stamp(slot.at) + ' · ' + slot.topic"
          ><span v-if="slot.title" class="pill">{{
            slot.status === 'scheduled' ? p.scheduled : p.ready
          }}</span></UiItem
        >
      </details>
    </section>
    <section class="panel">
      <div class="panel-head">
        <h2>{{ p.history }}</h2>
      </div>
      <UiItem
        v-for="d in data.history"
        :key="d.id"
        :title="d.title"
        :meta="d.topic + ' · ' + stamp(d.plannedAt)"
      />
      <p v-if="!data.history.length" class="history-empty">{{ p.emptyHistory }}</p>
    </section>
  </template>
  <UiDialog
    v-if="modal"
    :title="
      modal.kind === 'batch'
        ? p.confirm
        : modal.kind === 'review'
          ? p.read
          : modal.rule
            ? p.editRule
            : p.newRule
    "
    @close="modal = null"
    ><RuleForm
      v-if="modal.kind === 'rule' && data"
      :data="data"
      :members="state.members"
      :user-id="session.user!.id"
      :rule="modal.rule"
      @saved="saved"
    />
    <RunReview
      v-if="modal.kind === 'review'"
      :run="modal.run"
      :proposal="modal.draft"
      :read-only="modal.draft.reviewerId !== String(session.user!.id)"
      :state="state"
      :admin="admin"
      @saved="saved"
    />
    <div v-if="modal.kind === 'batch'" class="stack">
      <p>{{ p.future }}</p>
      <UiItem
        v-for="d in modal.drafts"
        :key="d.id"
        :title="d.title || d.topic"
        :meta="stamp(d.plannedAt!) + ' · ' + targetNames(d)"
      />
      <p v-if="batch.error.value" class="form-error" role="alert">{{ batch.error.value.message }}</p>
      <div class="actions">
        <UiButton @click="modal = null">{{ t.cancel }}</UiButton><UiButton
          primary
          :disabled="batch.isPending.value"
          @click="batch.mutate(modal.drafts)"
          >{{ p.confirm }}</UiButton
        >
      </div>
    </div></UiDialog
  >
</template>
<style scoped>
.panel {
  margin-bottom: 1rem;
}
.entry {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
  padding: 1rem;
  border-top: 1px solid var(--line, #d9dfdc);
}
.entry small {
  display: block;
}
.main-entry {
  flex: 1;
  min-width: min(15rem, 100%);
}
.entry h3 {
  font-size: 1rem;
  margin: 0.25rem 0;
}
.day {
  padding: 0.6rem 1rem;
}
.day summary {
  cursor: pointer;
  font-weight: 600;
}
.history-empty {
  padding: 0 1rem 1rem;
}
</style>
