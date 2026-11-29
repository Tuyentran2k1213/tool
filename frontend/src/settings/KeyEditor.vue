<script setup lang="ts">
import { computed, ref } from 'vue'
import UiButton from '../shared/UiButton.vue'
import UiField from '../shared/UiField.vue'
import { t } from '../i18n/vi'
import { settingsText as m } from '../i18n/settings'
import { edits, limit, type FieldMeta, type Extra } from './model'
const props = defineProps<{
  fields: FieldMeta[]
  secret?: boolean
  allowExtras?: boolean
  known?: string[]
  values?: Record<string, string>
  forbidden?: Set<string>
}>()
const changes = ref<Record<string, string>>({}),
  removed = ref<string[]>([]),
  extras = ref<Extra[]>([])
let nextId = 0
const names = computed(() => [
  ...new Set([
    ...props.fields.map((f) => f.key),
    ...(props.known || []),
    ...Object.keys(props.values || {}),
  ]),
])
const label = (key: string) => props.fields.find((f) => f.key === key)?.label || key
const saved = (key: string) => props.known?.includes(key) || Object.hasOwn(props.values || {}, key)
function append() {
  extras.value.push({ key: '', value: '', rowId: ++nextId })
}
function readEdits() {
  return edits({
    secret: Boolean(props.secret),
    names: new Set(names.value),
    initial: props.values || {},
    changes: changes.value,
    removed: new Set(removed.value),
    extras: extras.value,
    forbidden: props.forbidden,
  })
}
defineExpose({ readEdits })
</script>
<template>
  <fieldset class="subform stack">
    <legend>{{ secret ? t.credentials : t.fields }}</legend>
    <p v-if="secret" class="hint">{{ t.configHelp }}</p>
    <div v-for="key in names" :key="key">
      <UiField :label="label(key) + (secret && saved(key) ? ' · ' + t.has : '')">
        <textarea
          v-if="['replyText', 'topic', 'comments'].includes(key) && !secret"
          rows="3"
          :name="key"
          :value="changes[key] ?? values?.[key] ?? ''"
          :disabled="removed.includes(key)"
          @input="changes[key] = ($event.target as HTMLTextAreaElement).value"
        />
        <input
          v-else
          :name="key"
          :type="secret ? 'password' : 'text'"
          :value="changes[key] ?? (secret ? '' : values?.[key] || '')"
          :maxlength="secret ? limit.secret : limit.body"
          :autocomplete="secret ? 'new-password' : 'off'"
          :placeholder="secret && saved(key) ? '••••••••' : undefined"
          :disabled="removed.includes(key)"
          @input="changes[key] = ($event.target as HTMLInputElement).value"
        />
      </UiField>
      <label v-if="saved(key)" class="checkline"
        ><input v-model="removed" type="checkbox" :value="key" />{{
          secret ? t.removeSecret : t.clear
        }}</label
      >
    </div>
    <div v-for="r in extras" :key="r.rowId" class="subform stack">
      <div class="grid2">
        <UiField :label="t.keyName"
          ><input v-model="r.key" :maxlength="limit.key" autocomplete="off"
        /></UiField>
        <UiField :label="t.keyValue"
          ><input
            v-model="r.value"
            :type="secret ? 'password' : 'text'"
            :maxlength="secret ? limit.secret : limit.body"
            :autocomplete="secret ? 'new-password' : 'off'"
        /></UiField>
      </div>
      <div>
        <UiButton @click="extras = extras.filter((item) => item.rowId !== r.rowId)">{{
          m.discardRow
        }}</UiButton>
      </div>
    </div>
    <div v-if="allowExtras !== false">
      <UiButton icon="plus" @click="append">{{ secret ? t.addKey : m.genericSetting }}</UiButton>
    </div>
  </fieldset>
</template>
