<script setup lang="ts">
import { t } from '../../i18n/vi'
import { automationText as m } from '../../i18n/automation'
import { equal, type State } from '../../api'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
import { getFormats, type RecipeTarget } from './model'
const props = defineProps<{ state: State; usesAI: boolean }>()
const selected = defineModel<RecipeTarget[]>({ required: true })
const account = (id: string | number) => props.state.accounts.find((a) => equal(a.id, id))
function platform(target: RecipeTarget) {
  return props.state.platforms.find((p) => p.id === account(target.accountId)?.platform)
}
function add() {
  const index = props.state.accounts.findIndex(
      (a) => !selected.value.some((s) => equal(s.accountId, a.id)),
    ),
    a = props.state.accounts[index < 0 ? 0 : index]
  if (!a) return
  selected.value.push({
    accountId: a.id,
    format: getFormats(props.state, a.platform)[0]?.id || 'text',
    mode: 'manual',
    instruction: '',
  })
}
function changeAccount(target: RecipeTarget, id: string) {
  const a = account(id)
  if (!a) return
  target.accountId = a.id
  target.format = getFormats(props.state, a.platform)[0]?.id || 'text'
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
            <option v-for="a in state.accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select></UiField
        ><UiField :label="t.format"
          ><select
            :value="target.format"
            @change="changeFormat(target, ($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="f in getFormats(state, account(target.accountId)?.platform || '')"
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
      <UiField :label="m.instructions" :hint="usesAI ? undefined : m.instructionNoAI">
        <textarea rows="3" maxlength="1600" v-model="target.instruction" :disabled="!usesAI" />
      </UiField>
      <div>
        <UiButton @click="selected.splice(index, 1)">{{ m.removeTarget }}</UiButton>
      </div>
    </fieldset>
    <p v-if="!state.accounts.length" class="notice">{{ m.noAccounts }}</p>
    <div>
      <UiButton icon="plus" :disabled="!state.accounts.length || selected.length >= 12" @click="add">{{
        m.newTarget
      }}</UiButton>
    </div>
  </section>
</template>
