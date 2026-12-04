<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { request, type State, type Session } from '../../api'
import { t } from '../../i18n/vi'
import { automationText as m } from '../../i18n/automation'
import { UI } from '../../limits'
import UiButton from '../../shared/UiButton.vue'
import UiEmpty from '../../shared/UiEmpty.vue'
import UiItem from '../../shared/UiItem.vue'
import UiDialog from '../../shared/UiDialog.vue'
import WatchPanel from './WatchPanel.vue'
import VideoDownloads from './VideoDownloads.vue'
import BackgroundShelf from './BackgroundShelf.vue'
import { backgroundHash, dailyThreadsHash } from '../../shared/view'
import DailyThreads from './DailyThreads.vue'
import { dailyThreads as daily } from '../../i18n/dailyThreads'
import SourceForm from './SourceForm.vue'
import ProviderForm from './ProviderForm.vue'
import RecipeForm from './RecipeForm.vue'
import RunReview from './RunReview.vue'
import {
  emptyAutomation,
  dateOrBlank,
  type Source,
  type Recipe,
  type Run,
  type Provider,
  type AutomationState,
} from './model'
const props = defineProps<{
  state: State
  session: Session
  watchPage?: boolean
  initialTab?: Tab | 'daily'
  incomingVideo?: string
}>()
const emit = defineEmits<{ consumeVideo: []; accounts: [] }>()
type Tab = 'recipes' | 'sources' | 'providers' | 'runs' | 'downloads' | 'backgrounds'
type Modal =
  | { kind: 'daily' }
  | { kind: 'source'; source?: Source; dailySetup?: boolean }
  | { kind: 'recipe'; recipe?: Recipe }
  | { kind: 'provider'; provider: Provider }
  | { kind: 'run'; run: Run }
  | { kind: 'execute'; recipe: Recipe }
  | { kind: 'preview'; recipe: Recipe }
const tab = ref<Tab>(props.initialTab === 'daily' ? 'recipes' : props.initialTab || 'recipes'),
  modal = ref<Modal | null>(
    location.hash === dailyThreadsHash || props.initialTab === 'daily' ? { kind: 'daily' } : null,
  ),
  notice = ref('')
const scope = computed(() => ['workspace', props.session.workspace!.id, props.session.user!.id])
const cache = useQueryClient()
const query = useQuery({
  queryKey: computed(() => [...scope.value, 'automation']),
  queryFn: ({ signal }) => request<AutomationState>('automation', undefined, undefined, signal),
  refetchInterval: UI.refreshDeviceMs,
  retry: false,
})
const data = computed(() => ({ ...emptyAutomation, ...query.data.value })),
  admin = computed(() => ['owner', 'admin'].includes(props.session.workspace?.role || ''))
async function saved(message: string = t.saveOk) {
  modal.value = null
  notice.value = message
  await cache.invalidateQueries({ queryKey: scope.value })
}
const locator = ref('')
const incomingRecipe = ref('')
const facebookRecipes = computed(() => data.value.recipes.filter(isFacebookVideo))
const selectedIncoming = computed(
  () =>
    facebookRecipes.value.find((r) => r.id === incomingRecipe.value) ||
    (facebookRecipes.value.length === 1 ? facebookRecipes.value[0] : undefined),
)
function submitIncoming() {
  if (!selectedIncoming.value || !props.incomingVideo) return
  locator.value = props.incomingVideo
  preview.mutate(selectedIncoming.value.id)
}
function isFacebookVideo(recipe: Recipe) {
  return (
    recipe.media.enabled &&
    recipe.media.template !== 'thread_comments' &&
    data.value.sources.some(
      (s) => s.id === recipe.sourceId && ['facebook_page', 'facebook_link'].includes(s.type),
    )
  )
}
const preview = useMutation({
  mutationFn: (id: string) =>
    request('automation/preview-conversation', { id, locator: locator.value.trim() }),
  onSuccess: () => {
    tab.value = 'runs'
    if (props.incomingVideo && locator.value === props.incomingVideo) emit('consumeVideo')
    return saved(m.queued)
  },
})
function linkPreview(sourceId: string) {
  const type = data.value.sources.find((s) => s.id === sourceId)?.type || ''
  return (
    !['threads_feed', 'threads_selection'].includes(type) &&
    /^(facebook|x|reddit|youtube|tiktok|threads)_/.test(type)
  )
}
function tryVideo(recipe: Recipe, url = '') {
  locator.value = url
  preview.reset()
  modal.value = { kind: 'preview', recipe }
}
const run = useMutation({
  mutationFn: (id: string) => request('automation/run', { id }),
  onSuccess: () => {
    tab.value = 'runs'
    return saved(m.queued)
  },
})
async function onSourceSaved() {
  const resume = modal.value?.kind === 'source' && modal.value.dailySetup
  await saved()
  if (resume) modal.value = { kind: 'daily' }
}
function addSource() {
  tab.value = 'sources'
  modal.value = { kind: 'source' }
}
function execute(recipe: Recipe) {
  run.reset()
  modal.value = { kind: 'execute', recipe }
}
function useTab(p: Tab) {
  if (
    !props.watchPage &&
    !props.incomingVideo &&
    (p === 'backgrounds' || [backgroundHash, dailyThreadsHash].includes(location.hash))
  ) {
    history.replaceState(null, '', p === 'backgrounds' ? backgroundHash : '#automation')
  }
  tab.value = p
  notice.value = ''
  modal.value = null
}
const configFor = (id: string) => data.value.aiConfigs.find((c) => c.provider === id)
const title = computed(() => {
  const s = modal.value
  if (!s) return ''
  if (s.kind === 'daily') return daily.title
  if (s.kind === 'source') return s.source?.name || m.newSource
  if (s.kind === 'recipe') return s.recipe?.name || m.newRecipe
  if (s.kind === 'provider') return m.providerConfig + ' · ' + s.provider.name
  if (s.kind === 'preview') return m.tryVideo
  if (s.kind === 'execute') return m.runTitle
  return s.run.title || m.details
})
const statusText = (key: string) => m.statuses[key as keyof typeof m.statuses] || key
const recipeName = (id: string) => data.value.recipes.find((r) => r.id === id)?.name || id
const usesSlots = (id: string) =>
  data.value.recipes.some((r) => r.id === id && r.timing === 'account_slots')
</script>
<template>
  <header class="page-head">
    <div>
      <h1>{{ watchPage ? t.watch : m.title }}</h1>
      <p>{{ watchPage ? m.watchIntro : m.intro }}</p>
    </div>
    <div class="actions">
      <UiButton
        :disabled="query.isFetching.value"
        @click="
          watchPage
            ? cache.invalidateQueries({ queryKey: ['workspace', session.workspace!.id] })
            : query.refetch()
        "
        >{{ m.refresh }}</UiButton><UiButton
        v-if="!watchPage && admin && tab === 'recipes'"
        :disabled="!query.data.value"
        icon="plus"
        primary
        @click="modal = { kind: 'recipe' }"
        >{{ m.newRecipe }}</UiButton
      ><UiButton
        v-if="admin && !watchPage && tab === 'recipes'"
        :disabled="!query.data.value"
        @click="modal = { kind: 'daily' }"
        >{{ daily.open }}</UiButton
      ><UiButton
        v-if="admin && (watchPage || tab === 'sources')"
        :disabled="!query.data.value"
        icon="plus"
        primary
        @click="modal = { kind: 'source' }"
        >{{ m.newSource }}</UiButton
      >
    </div>
  </header>
  <div v-if="!watchPage" class="filters auto-tabs">
    <div class="seg" role="group" :aria-label="m.title">
      <button
        v-for="p in ['recipes', 'sources', 'downloads', 'backgrounds', 'providers', 'runs'] as const"
        :key="p"
        :aria-pressed="p === tab"
        :class="{ active: p === tab }"
        @click="useTab(p)"
      >
        {{ m[p] }}
      </button>
    </div>
  </div>
  <section v-if="incomingVideo && query.data.value" class="panel stack">
    <h2>{{ m.importFacebook }}</h2>
    <p>{{ incomingVideo }}</p>
    <template v-if="admin && facebookRecipes.length">
      <label v-if="facebookRecipes.length > 1"
        >{{ m.chooseFacebookRecipe }}
        <select v-model="incomingRecipe">
          <option value="">{{ m.chooseFacebookRecipe }}</option>
          <option v-for="r in facebookRecipes" :key="r.id" :value="r.id">{{ r.name }}</option>
        </select>
      </label>
      <UiButton :disabled="!selectedIncoming || preview.isPending.value" @click="submitIncoming">
        {{ m.importReview }}<template v-if="selectedIncoming"> · {{ selectedIncoming.name }}</template>
      </UiButton>
      <p v-if="preview.error.value" role="alert">{{ preview.error.value.message }}</p>
    </template>
    <p v-else>{{ admin ? m.setupFacebook : m.adminFacebook }}</p>
  </section>
  <section v-if="!watchPage && tab === 'backgrounds' && query.data.value" class="panel stack">
    <h2>{{ m.backgrounds }}</h2>
    <BackgroundShelf :items="data.backgrounds || []" />
  </section>
  <VideoDownloads v-if="!watchPage && tab === 'downloads'" :scope="scope" :admin="admin" />
  <p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <p v-if="query.isPending.value" role="status">{{ t.loading }}</p>
  <p v-else-if="query.error.value" role="alert" class="form-error">{{ query.error.value.message }}</p>
  <WatchPanel
    v-else-if="watchPage"
    :wid="String(session.workspace!.id)"
    :sources="data.sources"
    :admin="admin"
  />
  <template v-else>
    <section v-if="tab === 'sources'" class="panel">
      <UiEmpty
        v-if="!data.sources.length"
        icon="library"
        :title="m.noSources"
        :desc="m.noSourcesHint"
      /><UiItem
        v-for="s in data.sources"
        :key="s.id"
        icon="library"
        :title="s.name"
        :meta="(data.sourceTypes.find((a) => a.id === s.type)?.label || s.type) + ' · ' + s.locator"
        ><UiButton v-if="admin" @click="modal = { kind: 'source', source: s }">{{
          m.configure
        }}</UiButton></UiItem
      >
    </section>
    <section v-if="tab === 'providers'" class="panel">
      <UiEmpty v-if="!data.aiProviders.length" icon="configs" :title="m.noProviders" /><UiItem
        v-for="p in data.aiProviders"
        :key="p.id"
        icon="configs"
        :title="p.name"
        :meta="
          (data.aiConfigs.find((c) => c.provider === p.id)?.model || m.noKeys) +
          ' · ' +
          (p.id === 'agent' ? m.agentDesc : p.local ? m.localAI : m.needsKey)
        "
        ><small v-if="data.aiConfigs.some((c) => c.provider === p.id)"
          >{{ m.used }} · {{ data.aiConfigs.find((c) => c.provider === p.id)?.usedToday || 0 }} /
          {{ configFor(p.id)?.limit
          }}<template v-if="configFor(p.id)?.inputTokens !== undefined"
            ><br />{{ m.inputTokens }} · {{ configFor(p.id)?.inputTokens }} / {{ m.outputTokens }} ·
            {{ configFor(p.id)?.outputTokens || 0 }}</template
          ></small
        ><UiButton v-if="admin" @click="modal = { kind: 'provider', provider: p }">{{
          m.configure
        }}</UiButton></UiItem
      >
    </section>
    <section v-if="tab === 'recipes'" class="panel">
      <UiEmpty
        v-if="!data.recipes.length"
        icon="automation"
        :title="m.noRecipes"
        :desc="m.noRecipesHint"
        ><UiButton v-if="admin && !data.sources.length" @click="addSource">{{
          m.newSource
        }}</UiButton></UiEmpty
      ><UiItem
        v-for="r in data.recipes"
        :key="r.id"
        icon="automation"
        :title="r.name"
        :meta="
          [
            data.sources.find((s) => s.id === r.sourceId)?.name,
            r.frequency === 'watch'
              ? m.onNewPost
              : r.frequency === 'daily'
                ? m.daily + ' ' + r.time
                : r.intervalMinutes + ' ' + m.minutesUnit,
            r.approval === 'auto' ? m.auto : m.review,
            r.timing === 'account_slots' ? m.accountSlots : '',
            r.enabled && r.nextAt ? m.nextRun + ' ' + dateOrBlank(r.nextAt) : '',
            r.lastDetail,
          ]
            .filter(Boolean)
            .join(' · ')
        "
        ><span class="pill" :class="{ good: r.enabled }">{{
          r.enabled ? m.enabledLabel : m.disabledLabel
        }}</span
        ><template v-if="admin"
          ><UiButton @click="modal = { kind: 'recipe', recipe: r }">{{ t.edit }}</UiButton
          ><UiButton
            v-if="r.media.template === 'thread_comments' || isFacebookVideo(r)"
            @click="tryVideo(r)"
            >{{ m.tryVideo }}</UiButton
          ><UiButton v-if="r.frequency !== 'watch'" @click="execute(r)">{{ m.run }}</UiButton></template
        ></UiItem
      >
    </section>
    <template v-if="tab === 'runs'"
      ><section class="panel">
        <UiEmpty v-if="!data.runs.length" icon="clock" :title="m.noRuns" :desc="m.noRunsHint" /><UiItem
          v-for="x in data.runs"
          :key="x.id"
          icon="file"
          :title="x.title || recipeName(x.recipeId)"
          :meta="
            [recipeName(x.recipeId), dateOrBlank(x.createdAt), x.detail].filter(Boolean).join(' · ')
          "
          ><span
            class="pill"
            :class="{
              warn: x.status === 'review',
              bad: x.status === 'failed',
              good: x.status === 'scheduled',
            }"
            >{{ statusText(x.status) }}</span
          ><UiButton @click="modal = { kind: 'run', run: x }">{{
            x.status === 'review' ? m.reviewTitle : m.details
          }}</UiButton></UiItem
        >
      </section>
      <section v-if="data.polls.length" class="panel">
        <div class="panel-head">
          <h2>{{ m.pollHistory }}</h2>
        </div>
        <UiItem
          v-for="p in data.polls"
          :key="p.id"
          :title="recipeName(p.recipeId)"
          :meta="[dateOrBlank(p.createdAt), p.detail].filter(Boolean).join(' · ')"
          ><span class="pill">{{ statusText(p.status) }}</span></UiItem
        >
      </section></template
    >
  </template>
  <UiDialog v-if="modal" :title="title" @close="modal = null"
    ><DailyThreads
      @edit="(recipe) => (modal = { kind: 'recipe', recipe })"
      v-if="modal.kind === 'daily' && admin"
      :model="data"
      :state="state"
      @saved="saved"
      @source="(s) => (modal = { kind: 'source', source: s, dailySetup: true })"
      @accounts="emit('accounts')"
      @providers="useTab('providers')"
    /><SourceForm
      v-else-if="modal.kind === 'source' && admin"
      :model="data"
      :source="modal.source"
      :daily-setup="modal.dailySetup"
      @saved="onSourceSaved"
    /><ProviderForm
      v-else-if="modal.kind === 'provider' && admin"
      :devices="state.devices"
      :provider="modal.provider"
      :config="configFor(modal.provider.id)"
      @saved="saved()"
    /><RecipeForm
      v-else-if="modal.kind === 'recipe' && admin"
      :model="data"
      :state="state"
      :recipe="modal.recipe"
      @saved="saved()"
    /><RunReview
      v-else-if="modal.kind === 'run'"
      :run="modal.run"
      :account-slots="usesSlots(modal.run.recipeId)"
      :state="state"
      :admin="admin"
      @saved="saved()"
    />
    <form
      v-else-if="modal.kind === 'preview' && admin"
      class="stack"
      @submit.prevent="preview.mutate(modal.recipe.id)"
    >
      <p>{{ m.tryHint }}</p>
      <label v-if="!modal.recipe.media.minComments && linkPreview(modal.recipe.sourceId)"
        >{{ m.tryLink }}<input type="url" v-model="locator"
      /></label>
      <p v-if="preview.error.value" class="form-error" role="alert">
        {{ preview.error.value.message }}
      </p>
      <div class="modal-foot">
        <UiButton type="submit" primary :disabled="preview.isPending.value">{{ m.tryVideo }}</UiButton>
      </div>
    </form>
    <div v-else-if="modal.kind === 'execute' && admin" class="stack">
      <h3>{{ modal.recipe.name }}</h3>
      <p>{{ m.runHint }}</p>
      <p v-if="run.error.value" role="alert" class="form-error">{{ run.error.value.message }}</p>
      <div class="modal-foot">
        <UiButton @click="modal = null">{{ t.cancel }}</UiButton><UiButton
          primary
          :disabled="run.isPending.value"
          @click="run.mutate(modal.recipe.id)"
          >{{ m.runSubmit }}</UiButton
        >
      </div>
    </div></UiDialog
  >
</template>
<style scoped>
.auto-tabs .seg {
  max-width: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}
.auto-tabs .seg button {
  min-height: 40px;
}
</style>
