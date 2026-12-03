<script setup lang="ts">
import { computed, ref, watch, defineAsyncComponent } from 'vue'
import { t } from './i18n/vi'
import { equal, type Post } from './api'
import { useStudio } from './composables/useStudio'
import {
  backgroundHash,
  dailyThreadsHash,
  type GuideTab,
  pages,
  contentPages,
  type Page,
} from './shared/view'
import AuthScreen from './features/auth/AuthScreen.vue'
import NavigationRail from './shared/NavigationRail.vue'
import GuideView from './features/GuideView.vue'
import CalendarView from './features/calendar/CalendarView.vue'
import LibraryView from './features/calendar/LibraryView.vue'
import ComposerForm from './features/posts/ComposerForm.vue'
import PostDetails from './features/posts/PostDetails.vue'
import OperationsView from './features/operations/OperationsView.vue'
import SettingsPanel from './settings/SettingsPanel.vue'
import IntakePanel from './settings/IntakePanel.vue'
import UiDialog from './shared/UiDialog.vue'
import UiButton from './shared/UiButton.vue'
import UiBrand from './shared/UiBrand.vue'
import UiField from './shared/UiField.vue'
const AutomationView = defineAsyncComponent(() => import('./features/automation/AutomationView.vue'))
const PlannerView = defineAsyncComponent(() => import('./features/planner/PlannerView.vue'))
function readFacebookLink() {
  const value = new URLSearchParams(location.hash.slice(1)).get('facebook')
  if (!value) return ''
  try {
    const url = new URL(value)
    return url.origin === 'https://www.facebook.com' && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}
const incomingVideo = ref(readFacebookLink())
function historyVideoDone() {
  incomingVideo.value = ''
  history.replaceState(null, '', '#automation')
}
function readPage() {
  if (incomingVideo.value || [backgroundHash, dailyThreadsHash].includes(location.hash))
    return 'automation'
  const hash = location.hash.slice(1) as Page
  return pages.includes(hash) ? hash : 'calendar'
}
const operationsFilter = ref({ status: '', accountId: '' })
const page = ref<Page>(readPage()),
  invite = ref(new URLSearchParams(location.hash.slice(1)).get('invite') || ''),
  menu = ref(false),
  day = ref(new Date()),
  modal = ref<'compose' | 'post' | 'intake' | 'workspace' | ''>(''),
  current = ref<Post>(),
  workspaceName = ref('')
const { session, state, refresh, refreshSession, sessionAction, sessionQuery, stateQuery } =
  useStudio(page)
const admin = computed(() => ['owner', 'admin'].includes(session.value?.workspace?.role || '')),
  error = computed(
    () =>
      sessionQuery.error.value?.message ||
      stateQuery.error.value?.message ||
      sessionAction.error.value?.message ||
      '',
  )
watch(
  page,
  (p) => {
    document.title = t[p] + ' · ' + t.brand
  },
  { immediate: true },
)
watch(
  () => [session.value?.workspace?.id, session.value?.user?.id].join(':'),
  () => {
    modal.value = ''
    menu.value = false
    current.value = undefined
  },
)
const automationTab = ref<GuideTab>(location.hash === backgroundHash ? 'backgrounds' : 'recipes')
function navigate(p: Page, tab: GuideTab = 'recipes') {
  incomingVideo.value = ''
  automationTab.value = tab
  operationsFilter.value = { status: '', accountId: '' }
  page.value = p
  menu.value = false
  modal.value = ''
  if (!invite.value)
    history.replaceState(
      null,
      '',
      p === 'automation' && tab === 'daily'
        ? dailyThreadsHash
        : p === 'automation' && tab === 'backgrounds'
          ? backgroundHash
          : '#' + p,
    )
}
async function retryWorkspace() {
  sessionAction.reset()
  await refreshSession()
}
function compose(p?: Post) {
  current.value = p
  modal.value = 'compose'
}
function show(p: Post) {
  current.value = p
  modal.value = 'post'
}
async function saved() {
  await refresh()
  modal.value = ''
}
async function signedIn() {
  invite.value = new URLSearchParams(location.hash.slice(1)).get('invite') || ''
  await refreshSession()
}
async function sessionChange(path: string, data?: unknown) {
  if (sessionAction.isPending.value) return
  try {
    await sessionAction.mutateAsync({ path, data })
    modal.value = ''
    if (path === 'invites/accept') {
      invite.value = ''
      history.replaceState(null, '', '#' + page.value)
    }
  } catch {
    /* The mutation error is rendered at the call site. */
  }
}
const activePost = computed(
  () => state.value.posts.find((p) => equal(p.id, current.value?.id)) || current.value,
)
</script>
<template>
  <main v-if="!session" class="loading">
    <UiBrand />
    <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    <p v-else>{{ t.loading }}</p>
    <UiButton v-if="error" @click="sessionQuery.refetch()">{{ t.retry }}</UiButton>
  </main>
  <AuthScreen v-else-if="!session.user" :session="session" :invite="invite" @done="signedIn" /><template
    v-else
    ><a class="skip" href="#main">{{ t.skip }}</a>
    <div class="app" :class="{ open: menu }">
      <NavigationRail
        :session="session"
        :page="page"
        :open="menu"
        @menu="menu = $event"
        @page="navigate"
        @logout="sessionChange('logout')"
        @workspace="(id) => sessionChange('workspace/select', { id })"
        @create-workspace="modal = 'workspace'"
      />
      <main id="main" class="main" :inert="menu">
        <div class="breadcrumbs">
          {{ session.workspace?.name }} <span>/</span>
          {{ contentPages.includes(page) ? t.content : t.manage }}
        </div>
        <p v-if="state.schedulerEnabled === false" class="notice">{{ t.serverPaused }}</p>
        <div v-if="invite" class="notice between wrap">
          {{ t.invited
          }}<UiButton @click="sessionChange('invites/accept', { token: invite })">{{
            t.accept
          }}</UiButton>
        </div>
        <div v-if="error" class="form-error between wrap" role="alert">
          {{ error }}<UiButton @click="retryWorkspace">{{ t.retry }}</UiButton>
        </div>
        <template v-if="page === 'calendar' || page === 'library'"
          ><header class="page-head">
            <div>
              <h1>{{ t[page] }}</h1>
              <p>{{ t.description[page] }}</p>
            </div>
            <div class="actions">
              <UiButton v-if="page === 'library'" icon="planner" @click="navigate('planner')">{{
                t.planner
              }}</UiButton><UiButton icon="library" @click="modal = 'intake'">{{ t.intake }}</UiButton
              ><UiButton primary icon="plus" @click="compose()">{{ t.newPost }}</UiButton>
            </div>
          </header>
          <p v-if="stateQuery.isPending.value" role="status">{{ t.loading }}</p>
          <div v-if="!stateQuery.isPending.value && !state.accounts.length" class="notice between wrap">
            <span>{{ t.gettingStarted }}</span><UiButton @click="navigate('guide')">{{
              t.guide
            }}</UiButton>
          </div>
          <CalendarView
            v-if="!stateQuery.isPending.value && page === 'calendar'"
            :state="state"
            :day="day"
            @day="day = $event"
            @open="show"
            @compose="compose()" /><LibraryView
            v-else-if="page === 'library' && !stateQuery.isPending.value"
            :state="state"
            :key="String(session.workspace?.id)"
            :workspace="session.workspace?.id"
            :admin="admin"
            @refresh="refresh"
            @open="show"
        /></template>
        <GuideView v-else-if="page === 'guide'" :state="state" :admin="admin" @go="navigate" />
        <PlannerView
          v-else-if="page === 'planner' && session.workspace && session.user"
          :key="session.workspace.id + ':' + session.user.id"
          :state="state"
          :session="session"
          @setup="navigate('automation')"
        />
        <AutomationView
          :incoming-video="incomingVideo"
          @consume-video="historyVideoDone"
          @accounts="navigate('accounts')"
          :initial-tab="automationTab"
          :watch-page="page === 'watch'"
          v-else-if="(page === 'automation' || page === 'watch') && session.workspace && session.user"
          :key="String(session.workspace.id) + String(session.user.id) + page"
          :state="state"
          :session="session"
        />
        <OperationsView
          v-else-if="page === 'operations' && session.workspace && session.user"
          :key="String(session.workspace.id) + String(session.user.id)"
          :state="state"
          :session="session"
          :initial-status="operationsFilter.status"
          :initial-account="operationsFilter.accountId"
        />
        <SettingsPanel
          v-else-if="
            page !== 'operations' && page !== 'automation' && page !== 'watch' && page !== 'planner'
          "
          :key="String(session.workspace?.id) + '-' + page"
          :page="page"
          :session="session"
          :state="state"
          @refresh="refresh"
          @compose="compose()"
          @open-post="show"
        />
      </main>
    </div>
    <UiDialog v-if="modal === 'compose'" :title="current ? t.edit : t.newPost" @close="modal = ''"
      ><ComposerForm
        :post="current"
        :state="state"
        :date="day"
        :admin="admin"
        @saved="saved"
        @account="navigate('accounts')"
    /></UiDialog>
    <UiDialog v-if="modal === 'post' && activePost" :title="activePost.title" @close="modal = ''"
      ><PostDetails
        :post="activePost"
        :state="state"
        @saved="saved"
        @edit="compose(activePost)"
        @operations="
          (id) => {
            navigate('operations')
            operationsFilter = { status: 'needs_review', accountId: String(id) }
          }
        "
    /></UiDialog>
    <UiDialog v-if="modal === 'intake'" :title="t.intake" @close="modal = ''"
      ><IntakePanel @refresh="refresh"
    /></UiDialog>
    <UiDialog v-if="modal === 'workspace'" :title="t.createWorkspace" @close="modal = ''"
      ><form class="stack" @submit.prevent="sessionChange('workspaces', { name: workspaceName })">
        <UiField :label="t.workspaceName"
          ><input v-model.trim="workspaceName" required maxlength="100"
        /></UiField>
        <p v-if="sessionAction.error.value" class="form-error" role="alert">
          {{ sessionAction.error.value.message }}
        </p>
        <div class="modal-foot">
          <UiButton type="submit" primary :disabled="sessionAction.isPending.value">{{
            t.create
          }}</UiButton>
        </div>
      </form></UiDialog
    ></template
  >
</template>
