<script setup lang="ts">
import { computed, ref } from 'vue'
import { useQuery, useMutation } from '@tanstack/vue-query'
import { request, safeUrl } from '../../api'
import { UI } from '../../limits'
import { t } from '../../i18n/vi'
import { watchText as m } from '../../i18n/watch'
import { dateOrBlank, type Source } from './model'
import UiItem from '../../shared/UiItem.vue'
import UiButton from '../../shared/UiButton.vue'
import UiEmpty from '../../shared/UiEmpty.vue'
import UiField from '../../shared/UiField.vue'
import WatchHooks from './WatchHooks.vue'
type WatchSource = {
  sid: string
  status: 'waiting' | 'checking' | 'ok' | 'error'
  detail: string
  checkedAt: number
  pushAt: number
}
type InboxItem = {
  sid: string
  externalId: string
  sourceName: string
  title: string
  body: string
  url: string
  publishedAt: number
}
type Config = { sourceIds: string[]; minutes: number; rev: number }
type WatchState = {
  minutes: number
  rev: number
  supported: string[]
  sources: WatchSource[]
  items: InboxItem[]
  hooks: Record<'x' | 'facebook', boolean>
}
const props = defineProps<{ wid: string; sources: Source[]; admin: boolean }>()
const query = useQuery({
  queryKey: computed(() => ['workspace', props.wid, 'watch']),
  queryFn: ({ signal }) => request<WatchState>('watch', undefined, undefined, signal),
  refetchInterval: UI.refreshDeviceMs,
  retry: false,
})
const data = computed(() => query.data.value),
  form = ref<Config | null>(null)
const save = useMutation({
  mutationFn: (input: Config) => request('automation/watch', input),
  onSuccess: async () => {
    form.value = null
    await query.refetch()
  },
})
const names = computed(() => new Map(props.sources.map((s) => [s.id, s.name])))
const eligible = computed(() => props.sources.filter((s) => data.value?.supported.includes(s.type)))
async function edit() {
  const d = (await query.refetch()).data
  if (d) {
    save.reset()
    form.value = { sourceIds: d.sources.map((s) => s.sid), minutes: d.minutes, rev: d.rev }
  }
}
</script>
<template>
  <p v-if="query.error.value" role="alert" class="form-error">{{ query.error.value.message }}</p>
  <p v-if="query.isPending.value" role="status">{{ t.loading }}</p>
  <template v-if="data">
    <section class="panel">
      <div class="panel-head">
        <h2>{{ m.sources }} ({{ data.sources.length }})</h2>
        <UiButton v-if="admin && !form" @click="edit">{{ m.choose }}</UiButton>
      </div>
      <form v-if="form" class="stack" @submit.prevent="save.mutate(form)">
        <fieldset class="stack subform">
          <legend>{{ m.select }}</legend>
          <label v-for="s in eligible" :key="s.id" class="checkline"
            ><input v-model="form.sourceIds" type="checkbox" :value="s.id" /><span
              >{{ s.name }} · {{ s.locator }}</span
            ></label
          >
          <p v-if="!eligible.length">{{ m.emptySources }}</p>
        </fieldset>
        <UiField :label="m.minutes" :hint="m.limits"
          ><input required v-model.number="form.minutes" type="number" min="1" max="60"
        /></UiField>
        <p v-if="save.error.value" role="alert" class="form-error">{{ save.error.value.message }}</p>
        <div class="actions">
          <UiButton type="submit" primary :disabled="save.isPending.value">{{
            t.save
          }}</UiButton><UiButton :disabled="save.isPending.value" @click="form = null">{{
            t.cancel
          }}</UiButton>
        </div>
      </form>
      <template v-else
        ><p v-if="!data.sources.length">{{ m.emptySources }}</p>
        <UiItem
          v-for="s in data.sources"
          :key="s.sid"
          :title="names.get(s.sid) || s.sid"
          :meta="
            [
              s.checkedAt ? m.lastRead + ' ' + dateOrBlank(s.checkedAt) : '',
              s.pushAt ? m.lastPush + ' ' + dateOrBlank(s.pushAt) : '',
              s.detail,
            ]
              .filter(Boolean)
              .join(' · ')
          "
          ><span class="pill" :class="{ bad: s.status === 'error' }">{{
            s.status === 'waiting' ? m.pending : m[s.status]
          }}</span></UiItem
        >
        <p v-if="data.sources.length">
          {{ m.fallback }} · {{ data.minutes }} {{ m.minuteUnit }}
        </p></template
      >
      <p>{{ m.permission }}</p>
    </section>
    <section class="panel">
      <div class="panel-head">
        <h2>{{ m.inbox }}</h2>
      </div>
      <UiEmpty v-if="!data.items.length" icon="library" :title="m.noItems" :desc="m.hint" /><UiItem
        v-for="item in data.items"
        :key="item.sid + item.externalId + item.url"
        :title="item.title"
        :meta="item.sourceName + ' · ' + dateOrBlank(item.publishedAt)"
        ><template #meta
          ><p v-if="item.body && item.body !== item.title">{{ item.body }}</p></template
        ><a v-if="safeUrl(item.url)" :href="safeUrl(item.url)" target="_blank" rel="noreferrer">{{
          m.open
        }}</a></UiItem
      >
    </section>
    <WatchHooks v-if="admin" :wid="wid" :hooks="data.hooks" @saved="query.refetch()"
  /></template>
</template>
<style scoped>
.panel {
  padding: 1rem;
  margin-bottom: 1rem;
}
.stack {
  margin-block: 1rem;
}
.checkline,
.list-item {
  overflow-wrap: anywhere;
}
</style>
