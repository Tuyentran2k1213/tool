<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { equal, request, type Id, type Post } from '../../api'
import { queueText as q } from '../../i18n/postQueue'
import { t } from '../../i18n/vi'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
interface Slots {
  days: number[]
  times: string[]
  revision: number
  next: string | null
}
interface Receipt {
  entries: { id: Id; scheduledAt: string }[]
}
const props = defineProps<{ workspace: Id; account: Id; admin: boolean; posts: Post[] }>()
const emit = defineEmits<{ refresh: [] }>()
const query = useQuery({
  queryKey: ['post-queue', props.workspace, props.account],
  queryFn: ({ signal }) =>
    request<Slots>('post-queue/' + encodeURIComponent(props.account), undefined, undefined, signal),
  refetchOnWindowFocus: false,
})
const days = ref<number[]>([]),
  times = ref(''),
  revision = ref(0),
  selection = ref<Id[]>([])
function reset(rule: Slots) {
  days.value = [...rule.days]
  times.value = rule.times.join(', ')
  revision.value = rule.revision
}
watch(
  () => query.data.value,
  (rule, prev) => {
    if (rule && (!prev || rule.revision !== prev.revision)) reset(rule)
  },
  { immediate: true },
)
const parsedTimes = computed(() =>
  times.value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean),
)
const dirty = computed(() => {
  const rule = query.data.value
  return (
    rule &&
    ([...days.value].sort().join() !== rule.days.join() ||
      parsedTimes.value.join() !== rule.times.join())
  )
})
const drafts = computed(() =>
  props.posts.filter(
    (p) => !p.scheduledAt && p.targets.length === 1 && equal(p.targets[0].accountId, props.account),
  ),
)
const upcoming = computed(() =>
  props.posts
    .filter(
      (p) =>
        p.scheduledAt &&
        p.targets.some((j) => equal(j.accountId, props.account) && j.status === 'scheduled'),
    )
    .sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!)),
)
const save = useMutation({
  mutationFn: () =>
    request<Slots>('post-queue/settings', {
      accountId: props.account,
      revision: revision.value,
      days: days.value,
      times: parsedTimes.value,
    }),
  onSuccess: async () => {
    await query.refetch()
  },
})
const schedule = useMutation({
  mutationFn: () =>
    request<Receipt>('post-queue/schedule', {
      accountId: props.account,
      revision: revision.value,
      ids: [...selection.value],
    }),
  onSuccess: async () => {
    selection.value = []
    emit('refresh')
    await query.refetch()
  },
})
const pending = computed(() => save.isPending.value || schedule.isPending.value)
const error = computed(() => save.error.value || schedule.error.value || query.error.value)
const localTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
})
async function reload() {
  save.reset()
  schedule.reset()
  const { data } = await query.refetch()
  if (data) reset(data)
  emit('refresh')
}
</script>
<template>
  <p v-if="query.isPending.value" role="status">{{ t.loading }}</p>
  <div v-if="error" role="alert" class="notice">
    <span>{{ error.message }}</span> <UiButton @click="reload">{{ q.reload }}</UiButton>
  </div>
  <div v-if="query.data.value" class="stack">
    <form v-if="admin" class="stack" @submit.prevent="save.mutate()">
      <fieldset :disabled="pending">
        <legend>{{ q.days }}</legend>
        <div class="row wrap">
          <label v-for="day in [1, 2, 3, 4, 5, 6, 0]" :key="day" class="checkline"
            ><input v-model="days" type="checkbox" :value="day" />{{ q.labels[day] }}</label
          >
        </div>
      </fieldset>
      <UiField :label="q.times" :hint="q.timesHint"
        ><input v-model="times" type="text" :disabled="pending"
      /></UiField>
      <div>
        <UiButton type="submit" :disabled="pending || !days.length || !parsedTimes.length || !dirty">{{
          q.save
        }}</UiButton>
      </div>
      <small v-if="save.isSuccess.value && !dirty" role="status">{{ q.saved }}</small>
    </form>
    <p v-else-if="revision">
      {{ q.days }} · {{ query.data.value.days.map((d) => q.labels[d]).join(', ') }} · {{ q.times }} ·
      {{ query.data.value.times.join(', ') }}
    </p>
    <p class="notice">
      {{
        !revision
          ? q.emptyRule
          : dirty
            ? q.unsaved
            : query.data.value.next
              ? q.next + ' · ' + localTime.format(new Date(query.data.value.next))
              : q.noRoom
      }}
    </p>
    <div>
      <h3>{{ q.scheduled }} · {{ upcoming.length }}</h3>
      <p>
        {{ q.autoHelp }} <a href="/#guide" target="_blank" rel="noopener">{{ q.guide }}</a>
      </p>
      <ul v-if="upcoming.length">
        <li v-for="p in upcoming" :key="p.id">
          {{ localTime.format(new Date(p.scheduledAt!)) }} · {{ p.title }}
        </li>
      </ul>
    </div>
    <div>
      <h3>{{ q.drafts }}</h3>
      <p>{{ q.hint }}</p>
    </div>
    <fieldset v-if="drafts.length" :disabled="pending">
      <legend>{{ q.count }} · {{ selection.length }}</legend>
      <label v-for="post in drafts" :key="post.id" class="checkline">
        <input v-model="selection" type="checkbox" :value="post.id" />
        <strong v-if="selection.includes(post.id)">{{ selection.indexOf(post.id) + 1 }}</strong>
        {{ post.title }} · {{ post.targets[0].mode === 'api' ? t.api : t.manualOnly }}
      </label>
    </fieldset>
    <p v-else>{{ q.noDrafts }}</p>
    <div v-if="drafts.length">
      <UiButton
        primary
        :disabled="!selection.length || pending || dirty || !query.data.value.next"
        @click="schedule.mutate()"
        >{{ q.schedule }}</UiButton
      >
    </div>
    <div v-if="schedule.data.value" role="status">
      <strong>{{ q.receipt }}</strong>
      <ol>
        <li v-for="entry in schedule.data.value.entries" :key="entry.id">
          {{ posts.find((p) => p.id === entry.id)?.title }} ·
          {{ localTime.format(new Date(entry.scheduledAt)) }}
        </li>
      </ol>
    </div>
  </div>
</template>
