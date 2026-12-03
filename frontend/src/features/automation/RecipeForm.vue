<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Field } from 'vee-validate'
import { z } from 'zod'
import { t } from '../../i18n/vi'
import { dailyThreads as d } from '../../i18n/dailyThreads'
import { automationText as m } from '../../i18n/automation'
import { request, type State } from '../../api'
import SaveForm from '../../settings/SaveForm.vue'
import UiField from '../../shared/UiField.vue'
import { required, read, type FormValues } from '../../settings/model'
import { initialMedia, newRecipe, type Recipe, type AutomationState, type Rank } from './model'
import MediaControls from './MediaControls.vue'
import TargetsEditor from './TargetsEditor.vue'
const props = defineProps<{ model: AutomationState; state: State; recipe?: Recipe }>()
const emit = defineEmits<{ saved: [] }>()
const defaults = newRecipe(props.model.sources[0]?.id || '')
if (!props.recipe && props.model.backgrounds?.length) {
  defaults.media.backgroundMode = 'shuffle'
  defaults.media.backgroundGroup = 'all'
}
const form = ref<Omit<Recipe, 'id'>>(
  props.recipe
    ? {
        ...defaults,
        ...JSON.parse(JSON.stringify(props.recipe)),
        media: {
          ...initialMedia(),
          captionsOnly: false,
          ...(props.recipe.media.template === 'thread_comments'
            ? { layout: 'classic' as const, voiceMode: 'single' as const }
            : {}),
          ...props.recipe.media,
        },
      }
    : defaults,
)
const source = computed(() => props.model.sources.find((s) => s.id === form.value.sourceId))
const ranks = computed<Rank[]>(() =>
  source.value?.rankedThreads
    ? ['latest', 'hot', 'oldest', 'random']
    : props.model.sourceTypes.find((t) => t.id === source.value?.type)?.ranking || ['latest'],
)
watch(
  ranks,
  (values) => {
    if (!values.includes(form.value.rank)) form.value.rank = values[0] || 'latest'
  },
  { immediate: true },
)
const previousProvider = ref('')
const usesLanguageAI = computed({
  get: () => form.value.aiProvider !== 'none',
  set: (on: boolean) => {
    if (!on) previousProvider.value = form.value.aiProvider
    form.value.aiProvider = on
      ? previousProvider.value ||
        props.model.aiConfigs[0]?.provider ||
        props.model.aiProviders[0]?.id ||
        'none'
      : 'none'
  },
})
const uploading = ref(false)
const schema = z.object({ name: required(100) })
const editMedia = computed(() => props.model.capabilities)
const providerReady = computed(
  () =>
    form.value.aiProvider === 'none' ||
    props.model.aiConfigs.some(
      (c) =>
        c.provider === form.value.aiProvider &&
        c.model &&
        (!props.model.aiProviders.find((p) => p.id === c.provider)?.needsKey || c.hasKey),
    ),
)
async function save(v: FormValues) {
  if (uploading.value) throw Error(t.remaining)
  if (!source.value) throw Error(m.sourceRequired)
  if (!form.value.targets.length) throw Error(m.noTarget)
  const ids = new Set(form.value.targets.map((t) => t.accountId + ':' + t.format))
  if (ids.size !== form.value.targets.length) throw Error(m.duplicateDestination)
  if (form.value.media.enabled) {
    const { originalId, stemId, audioMode, originalFor, rightsConfirmed, vietnameseSrt } =
      form.value.media
    if (!rightsConfirmed) throw Error(m.confirmRights)
    const settings = form.value.media
    if (
      settings.template === 'thread_comments' &&
      ['random', 'rotate'].includes(settings.voiceMode || '') &&
      settings.commentVoices?.length === 0
    )
      throw Error(d.selectOne)
    if (
      form.value.media.template !== 'thread_comments' &&
      (originalId || vietnameseSrt || (audioMode === 'stem' && stemId)) &&
      !originalFor?.trim()
    )
      throw Error(m.originalForHint)
  }
  const media = form.value.media.enabled
    ? { ...form.value.media, ...(form.value.media.audioMode === 'stem' ? {} : { stemId: undefined }) }
    : { enabled: false }
  await request('automation/recipes', {
    ...form.value,
    id: props.recipe?.id,
    name: read(v, 'name').trim(),
    media,
    targets: form.value.targets.map((t) => ({ ...t, instruction: t.instruction.trim() })),
  })
  emit('saved')
}
</script>
<template>
  <SaveForm :schema="schema" :initial="{ name: form.name }" :save="save">
    <UiField :label="t.name"><Field name="name" required maxlength="100" /></UiField
    ><UiField :label="m.source"
      ><select v-model="form.sourceId" required>
        <option v-for="s in model.sources" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select></UiField
    >
    <p v-if="!model.sources.length" class="notice">{{ m.sourceRequired }}</p>
    <fieldset class="subform stack">
      <legend>{{ m.schedule }}</legend>
      <label class="checkline"><input v-model="form.enabled" type="checkbox" />{{ m.enabled }}</label>
      <div class="grid2">
        <UiField :label="m.frequency"
          ><select v-model="form.frequency">
            <option value="daily">{{ m.daily }}</option>
            <option v-if="ranks.includes('latest')" value="watch">{{ m.onNewPost }}</option>
            <option value="interval">{{ m.interval }}</option>
          </select></UiField
        ><UiField v-if="form.frequency === 'daily'" :label="m.time" :hint="m.zone"
          ><input v-model="form.time" type="time" required /></UiField
        ><UiField v-else-if="form.frequency === 'interval'" :label="m.minutes"
          ><input v-model.number="form.intervalMinutes" type="number" min="5" max="1440" required
        /></UiField>
      </div>
      <p v-if="form.frequency === 'watch'" class="notice">{{ m.watchRecipeHint }}</p>
      <div v-else class="grid2">
        <UiField :label="m.rank"
          ><select v-model="form.rank">
            <option v-for="r in ranks" :key="r" :value="r">{{ m[r] }}</option>
          </select></UiField
        ><UiField :label="m.lookback"
          ><input type="number" min="1" max="168" v-model.number="form.lookbackHours" required
        /></UiField>
      </div>
      <UiField v-if="form.frequency !== 'watch'" :label="m.items"
        ><input v-model.number="form.itemsPerRun" type="number" min="1" max="10" required
      /></UiField>
    </fieldset>
    <fieldset class="subform stack">
      <legend>{{ m.publishing }}</legend>
      <p class="hint">{{ m.noLanguageAI }}</p>
      <label class="checkline"
        ><input v-model="usesLanguageAI" type="checkbox" role="switch" />{{ m.useLanguageAI }}</label
      >
      <div v-if="usesLanguageAI" class="grid2">
        <UiField :label="m.provider"
          ><select v-model="form.aiProvider">
            <option value="none">{{ m.native }}</option>
            <option v-for="p in model.aiProviders" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select></UiField
        ><UiField :label="m.budget" :hint="m.callCapHint"
          ><input type="number" v-model.number="form.dailyBudget" min="0" max="100" required
        /></UiField>
      </div>
      <label v-if="usesLanguageAI" class="checkline"
        ><input v-model="form.rewriteAI" type="checkbox" role="switch" />{{ m.rewriteAI }}</label
      >
      <p v-if="usesLanguageAI" class="hint">{{ m.keepCopy }}</p>
      <p v-if="!providerReady" class="notice">{{ m.configureProviderFirst }}</p>
      <div class="grid2">
        <UiField :label="m.approval"
          ><select v-model="form.approval">
            <option value="review">{{ m.review }}</option>
            <option value="auto">{{ m.auto }}</option>
          </select></UiField
        ><UiField :label="m.timing"
          ><select v-model="form.timing">
            <option value="delay">{{ m.delayTiming }}</option>
            <option value="account_slots">{{ m.accountSlots }}</option>
          </select></UiField
        >
      </div>
      <p v-if="form.timing === 'account_slots'" class="notice">
        {{ m.slotHelp }} <a href="/#library" target="_blank" rel="noopener">{{ m.openQueue }}</a>
      </p>
      <div v-else>
        <UiField :label="m.delay"
          ><input v-model.number="form.delayMinutes" type="number" min="0" max="10080" required
        /></UiField>
      </div>
      <p v-if="form.approval === 'auto'" class="notice">{{ m.enableConfirm }}</p>
    </fieldset>
    <MediaControls
      v-model="form.media"
      :language-ai="usesLanguageAI"
      :youtube="source?.type.startsWith('youtube_')"
      :capabilities="editMedia"
      :studio-style="model.reelStudio"
      :threads="source?.type.startsWith('threads_')"
      :backgrounds="model.backgrounds"
      @uploading="uploading = $event"
    />
    <TargetsEditor
      v-model="form.targets"
      :state="state"
      :video-only="form.media.enabled && form.media.template === 'thread_comments'"
      :uses-a-i="usesLanguageAI && form.rewriteAI !== false"
    />
  </SaveForm>
</template>
