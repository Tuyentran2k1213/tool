<script setup lang="ts">
import { computed, watch } from 'vue'
import { t } from '../../i18n/vi'
import { automationText as m } from '../../i18n/automation'
import { equal, type State } from '../../api'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
import { getFormats, type RecipeTarget } from './model'
const props = defineProps<{ state: State; usesAI: boolean; videoOnly?: boolean }>()
const selected = defineModel<RecipeTarget[]>({ required: true })
const account = (id: string | number) => props.state.accounts.find((a) => equal(a.id, id))
function platform(target: RecipeTarget) {
  return props.state.platforms.find((p) => p.id === account(target.accountId)?.platform)
}
const formats = (pid: string) =>
  getFormats(props.state, pid).filter(
    (f) => !props.videoOnly || ['shorts', 'reel', 'video'].includes(f.id),
  )
const accounts = computed(() => props.state.accounts.filter((a) => formats(a.platform).length))
const defaultFormat = (pid: string) => {
  const options = formats(pid)
  return (
    (props.videoOnly && options.find((f) => ['reel', 'shorts'].includes(f.id))?.id) ||
    options[0]?.id ||
    ''
  )
}
watch(
  () => props.videoOnly,
  (enabled) => {
    if (!enabled) return
    for (const target of selected.value) {
      const pid = account(target.accountId)?.platform || ''
      if (!formats(pid).some((f) => f.id === target.format)) changeFormat(target, defaultFormat(pid))
    }
  },
)
function add() {
  const index = accounts.value.findIndex((a) => !selected.value.some((s) => equal(s.accountId, a.id))),
    a = accounts.value[index < 0 ? 0 : index]
  if (!a) return
  selected.value.push({
    accountId: a.id,
    format: defaultFormat(a.platform),
    mode: 'manual',
    instruction: '',
  })
}
function changeAccount(target: RecipeTarget, id: string) {
  const a = account(id)
  if (!a) return
  target.accountId = a.id
  target.format = defaultFormat(a.platform)
  target.mode = 'manual'
}
function changeFormat(target: RecipeTarget, format: string) {
  target.format = format
  if (!platform(target)?.automatic.includes(format)) target.mode = 'manual'
}
</script>
<template>
  <section class="stack">
    <div>
      <h3>{{ m.stepChoice }}</h3>
      <p class="hint">{{ m.targetHint }}</p>
    </div>
    <fieldset v-for="(target, index) in selected" :key="index" class="subform stack">
      <div class="grid2">
        <UiField :label="t.account"
          ><select
            :value="target.accountId"
            @change="changeAccount(target, ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="a in accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select></UiField
        ><UiField :label="t.format"
          ><select
            :value="target.format"
            @change="changeFormat(target, ($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="f in formats(account(target.accountId)?.platform || '')"
              :key="f.id"
              :value="f.id"
            >
              {{ f.name }}
            </option>
          </select></UiField
        >
      </div>
      <UiField :label="t.mode"
        ><select v-model="target.mode">
          <option value="manual">{{ t.manual }}</option>
          <option v-if="platform(target)?.automatic.includes(target.format)" value="api">
            {{ t.api }}
          </option>
        </select></UiField
      >
      <details :open="!!(target.keywords || target.sourceTags || target.outputTags)">
        <summary>{{ m.targetTopic }}</summary>
        <div class="stack">
          <UiField :label="m.keywords" :hint="m.keywordsHint"
            ><input v-model="target.keywords" maxlength="1600"
          /></UiField>
          <UiField :label="m.sourceTags" :hint="m.sourceTagsHint"
            ><input v-model="target.sourceTags" maxlength="1600"
          /></UiField>
          <UiField :label="m.outputTags" :hint="m.outputTagsHint"
            ><input v-model="target.outputTags" maxlength="1600"
          /></UiField>
        </div>
      </details>
      <UiField :label="m.instructions" :hint="usesAI ? undefined : m.instructionNoAI">
        <textarea rows="3" maxlength="1600" v-model="target.instruction" :disabled="!usesAI" />
      </UiField>
      <div>
        <UiButton @click="selected.splice(index, 1)">{{ m.removeTarget }}</UiButton>
      </div>
    </fieldset>
    <p v-if="!state.accounts.length" class="notice">{{ m.noAccounts }}</p>
    <div>
      <UiButton icon="plus" :disabled="!accounts.length || selected.length >= 12" @click="add">{{
        m.newTarget
      }}</UiButton>
    </div>
  </section>
</template>
