<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { request, mediaLink } from '../../api'
import { vd } from '../../i18n/videoDownload'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
const props = defineProps<{ scope: (string | number)[]; admin: boolean }>()
const url = ref(''),
  height = ref(720),
  kind = ref<'youtube' | 'mp4'>('youtube'),
  local = ref(false),
  cookies = ref(false),
  rights = ref(false)
const urlInput = ref<HTMLInputElement>()
async function usePublisherLink() {
  kind.value = 'mp4'
  url.value = ''
  rights.value = false
  local.value = false
  start.reset()
  await nextTick()
  urlInput.value?.focus()
}
type Entry = {
  kind: 'youtube' | 'mp4'
  id: string
  title: string
  status: 'running' | 'ready' | 'failed'
  detail: string
  mediaId: string | null
}
const query = useQuery({
  queryKey: computed(() => [...props.scope, 'video-imports']),
  queryFn: ({ signal }) => request<Entry[]>('automation/video-imports', undefined, undefined, signal),
  refetchInterval: (q) => (q.state.data?.some((r) => r.status === 'running') ? 2500 : 15000),
})
const start = useMutation({
  mutationFn: () =>
    request('automation/video-import', {
      url: url.value,
      kind: kind.value,
      height: height.value,
      rightsConfirmed: rights.value,
    }),
  onSuccess: () => query.refetch(),
})
const command = computed(() => {
  if (!rights.value) return ''
  try {
    const u = new URL(url.value),
      host = u.hostname.replace(/^www\./, '')
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !['youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)
    )
      return ''
    const id =
      host === 'youtu.be'
        ? u.pathname.slice(1)
        : u.pathname === '/watch'
          ? u.searchParams.get('v')
          : /^\/(?:shorts|live)\/([\w-]+)\/?$/.exec(u.pathname)?.[1]
    return id && /^[\w-]{11}$/.test(id)
      ? [
          'python studio-youtube.py',
          '--id=' + id,
          '--height',
          height.value,
          cookies.value ? '--choose-cookies' : '',
        ]
          .filter(Boolean)
          .join(' ')
      : ''
  } catch {
    return ''
  }
})
</script>
<template>
  <section class="panel stack">
    <h2>{{ vd.title }}</h2>
    <form v-if="admin" class="stack" @submit.prevent="(!local || kind === 'mp4') && start.mutate()">
      <div class="grid2">
        <UiField :label="vd.source"
          ><select v-model="kind">
            <option value="youtube">{{ vd.youtube }}</option>
            <option value="mp4">{{ vd.mp4 }}</option>
          </select></UiField
        >
        <UiField v-if="kind === 'youtube'" :label="vd.quality"
          ><select v-model.number="height">
            <option v-for="h in [360, 480, 720, 1080]" :key="h" :value="h">
              {{ vd.resolution(h) }}
            </option>
          </select></UiField
        >
      </div>
      <UiField :label="vd.url" :hint="kind === 'mp4' ? vd.directHint : vd.limit"
        ><input ref="urlInput" type="url" v-model.trim="url" required maxlength="4096"
      /></UiField>
      <UiField v-if="kind === 'youtube'" :label="vd.place"
        ><select v-model="local">
          <option :value="false">{{ vd.server }}</option>
          <option :value="true">{{ vd.local }}</option>
        </select></UiField
      >
      <label class="checkline"
        ><input type="checkbox" v-model="rights" required />{{ vd.rights }}</label
      >
      <template v-if="local && kind === 'youtube'">
        <p>{{ vd.setup }}</p>
        <a href="/downloads/studio-youtube.py" download>{{ vd.script }}</a>
        <label class="checkline"><input type="checkbox" v-model="cookies" />{{ vd.cookie }}</label>
        <p v-if="cookies">{{ vd.private }}</p>
        <pre>{{ vd.install }}</pre>
        <pre v-if="command">{{ command }}</pre>
        <p v-else>{{ vd.missing }}</p>
      </template>
      <div v-else>
        <UiButton type="submit" primary :disabled="!url || !rights || start.isPending.value">{{
          vd.start
        }}</UiButton>
      </div>
      <p v-if="start.error.value" role="alert">{{ start.error.value.message }}</p>
    </form>
    <p class="hint">{{ vd.manual }}</p>
    <p v-if="query.error.value" role="alert">{{ query.error.value.message }}</p>
    <h3 v-if="query.data.value?.length">{{ vd.history }}</h3>
    <div v-for="row in query.data.value" :key="row.id" class="subform stack">
      <strong>{{ row.title }}</strong><span role="status"
        >{{ vd[row.status] }} · {{ row.detail || vd.title }}</span
      >
      <a v-if="row.mediaId" :href="mediaLink('local:' + row.mediaId)" download>{{ vd.save }}</a>
      <UiButton
        v-if="admin && row.kind === 'youtube' && row.status === 'failed'"
        @click="usePublisherLink"
        >{{ vd.usePublisher }}</UiButton
      >
    </div>
  </section>
</template>
