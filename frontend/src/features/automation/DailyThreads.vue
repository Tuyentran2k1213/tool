<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation } from '@tanstack/vue-query'
import { request, type State } from '../../api'
import { dailyThreads as d } from '../../i18n/dailyThreads'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
import type { AutomationState, ReelStyle } from './model'
import ReelStyleControls from './ReelStyleControls.vue'
const props = defineProps<{ model: AutomationState; state: State }>()
const emit = defineEmits<{
  saved: [message: string]
  source: [item?: AutomationState['sources'][number]]
  accounts: []
}>()
const custom = ref<ReelStyle>({})
const style = computed(() => ({ ...props.model.reelStudio?.defaults, ...custom.value }))
const source = ref(''),
  page = ref('')
const sources = computed(() => props.model.sources.filter((s) => s.rankedThreads))
const pendingSources = computed(() =>
  props.model.sources.filter(
    (s) =>
      ['threads_search', 'threads_account'].includes(s.type) &&
      !s.rankedThreads &&
      !(s.type === 'threads_account' && s.locator === 'me'),
  ),
)
const pages = computed(() => props.state.accounts.filter((a) => a.platform === 'facebook_page'))
const account = computed(() => pages.value.find((a) => String(a.id) === page.value))
const ready = computed(
  () =>
    props.model.capabilities.tts &&
    props.model.capabilities.ffmpeg &&
    props.model.backgrounds?.some((b) => b.group === 'parkour'),
)
const save = useMutation({
  mutationFn: () =>
    request<{ existing?: boolean }>('automation/daily-threads', {
      sourceId: source.value,
      accountId: page.value,
      style: custom.value,
    }),
  onSuccess: (r) => emit('saved', r.existing ? d.exists : d.activated),
})
</script>
<template>
  <form class="stack" @submit.prevent="save.mutate()">
    <p>{{ d.description }}</p>
    <UiField :label="d.source"
      ><select v-model="source" required>
        <option disabled value="">{{ d.chooseSource }}</option>
        <option v-for="s in sources" :key="s.id" :value="s.id">{{ s.name }} · {{ s.locator }}</option>
      </select></UiField
    >
    <p v-if="!sources.length">{{ d.noSource }}</p>
    <p class="hint">{{ d.sourceHelp }}</p>
    <div class="actions">
      <UiButton @click="emit('source')">{{ d.addSource }}</UiButton>
      <UiButton v-for="s in pendingSources" :key="s.id" @click="emit('source', s)"
        >{{ d.connect }} · {{ s.name }}</UiButton
      >
    </div>
    <UiField :label="d.page"
      ><select v-model="page" required>
        <option disabled value="">{{ d.choosePage }}</option>
        <option v-for="a in pages" :key="a.id" :value="a.id">{{ a.name }}</option>
      </select></UiField
    >
    <template v-if="!pages.length"
      ><p>{{ d.noPage }}</p>
      <UiButton @click="emit('accounts')">{{ d.addPage }}</UiButton></template
    >
    <p v-if="account" class="notice">
      {{
        account.secretKeys.includes('accessToken') &&
        /^\d+$/.test(String(account.settings.pageId || ''))
          ? d.api
          : d.manual
      }}
    </p>
    <ReelStyleControls
      :settings="style"
      :catalog="model.reelStudio"
      threads
      @change="Object.assign(custom, $event)"
    />
    <p>{{ d.dedup }}</p>
    <p>{{ d.review }}</p>
    <details>
      <summary>{{ d.guide }}</summary>
      <p>{{ d.example }}</p>
      <pre class="preview">{{ JSON.stringify(d.feedExample, null, 2) }}</pre>
      <p>{{ d.skipped }}</p>
    </details>
    <p v-if="!ready" class="notice">{{ d.readiness }}</p>
    <p v-if="save.error.value" role="alert" class="form-error">{{ save.error.value.message }}</p>
    <small>{{ d.rights }}</small>
    <div class="modal-foot">
      <UiButton primary type="submit" :disabled="!ready || !source || !page || save.isPending.value">{{
        d.activate
      }}</UiButton>
    </div>
  </form>
</template>
