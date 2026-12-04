<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation } from '@tanstack/vue-query'
import { request, type State } from '../../api'
import { dailyThreads as d } from '../../i18n/dailyThreads'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
import type { AutomationState, ReelStyle, Rank, Recipe } from './model'
import ReelStyleControls from './ReelStyleControls.vue'
import ReelVoiceControls from './ReelVoiceControls.vue'
import ReelBackgroundControls from './ReelBackgroundControls.vue'
import { automationText as m } from '../../i18n/automation'
const props = defineProps<{ model: AutomationState; state: State }>()
const emit = defineEmits<{
  saved: [message: string]
  source: [item?: AutomationState['sources'][number]]
  accounts: []
  providers: []
  edit: [recipe: Recipe]
}>()
const custom = ref<ReelStyle>({
  backgroundMode: 'shuffle',
  backgroundGroup: 'parkour',
  voiceMode: 'rotate',
  commentCount: 20,
})
const agentConfig = computed(() => props.model.aiConfigs.find((c) => c.provider === 'agent'))
const useAgent = ref(false)
const runMode = ref<'daily' | 'once'>('daily')
const rank = ref<Rank>('hot')
const time = ref('08:00')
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
const existing = computed(() =>
  props.model.recipes.find(
    (r) =>
      r.sourceId === source.value &&
      r.media.minComments &&
      r.targets.length === 1 &&
      String(r.targets[0].accountId) === page.value,
  ),
)
const validVoices = computed(
  () =>
    !['random', 'rotate'].includes(style.value.voiceMode || '') ||
    style.value.commentVoices === undefined ||
    style.value.commentVoices.length > 0,
)
const ready = computed(
  () =>
    (style.value.voiceMode === 'silent' || props.model.capabilities.tts) &&
    props.model.capabilities.ffmpeg &&
    props.model.backgrounds?.some((b) =>
      style.value.backgroundMode === 'fixed'
        ? b.id === style.value.backgroundPreset
        : style.value.backgroundGroup === 'all' || b.group === style.value.backgroundGroup,
    ),
)
const save = useMutation({
  mutationFn: () =>
    request<{ existing?: boolean }>('automation/daily-threads', {
      sourceId: source.value,
      accountId: page.value,
      style: custom.value,
      useAgent: useAgent.value,
      runMode: runMode.value,
      time: time.value,
      rank: rank.value,
    }),
  onSuccess: (r) =>
    emit('saved', r.existing ? d.exists : runMode.value === 'once' ? d.onceSaved : d.activated),
})
</script>
<template>
  <form class="stack" @submit.prevent="!existing && ready && validVoices && save.mutate()">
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
    <div v-if="existing" class="stack">
      <p>{{ d.exists }}</p>
      <div>
        <UiButton primary @click="emit('edit', existing)">{{ d.editExisting }}</UiButton>
      </div>
    </div>
    <template v-else
      ><details class="subform">
        <summary>{{ d.settings }}</summary>
        <div class="stack">
          <UiField :label="d.runMode"
            ><select v-model="runMode">
              <option value="daily">{{ d.dailyRun }}</option>
              <option value="once">{{ d.once }}</option>
            </select></UiField
          >
          <UiField v-if="runMode === 'daily'" :label="m.time" :hint="m.zone"
            ><input v-model="time" required type="time"
          /></UiField>
          <UiField :label="m.rank"
            ><select v-model="rank">
              <option v-for="r in ['hot', 'latest', 'oldest', 'random'] as const" :key="r" :value="r">
                {{ m[r] }}
              </option>
            </select></UiField
          >
          <UiField :label="m.commentCount"
            ><select v-model.number="custom.commentCount">
              <option v-for="count in [10, 20]" :value="count" :key="count">{{ count }}</option>
            </select></UiField
          >
          <ReelBackgroundControls
            :settings="style"
            :items="model.backgrounds || []"
            @change="Object.assign(custom, $event)"
          />
          <ReelVoiceControls
            :settings="style"
            :caps="model.capabilities"
            @change="Object.assign(custom, $event)"
          />
        </div>
      </details>
      <fieldset class="subform stack">
        <legend>{{ m.editorialAI }}</legend>
        <label v-if="agentConfig" class="checkline"
          ><input v-model="useAgent" type="checkbox" />{{ m.editWithAgent }} ·
          {{ agentConfig.engine }} / {{ agentConfig.model }}</label
        >
        <template v-else
          ><small>{{ m.agentOptional }}</small
          ><UiButton @click="emit('providers')">{{ m.bindEditorialAgent }}</UiButton></template
        >
        <label v-if="useAgent && agentConfig" class="checkline"
          ><input v-model="custom.aiOutro" type="checkbox" />{{ m.aiOutro }}</label
        >
      </fieldset>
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
        <UiButton
          primary
          type="submit"
          :disabled="!ready || !validVoices || !source || !page || save.isPending.value"
          >{{ runMode === 'once' ? d.once : d.activate }}</UiButton
        >
      </div></template
    >
  </form>
</template>
