<script setup lang="ts">
import { computed } from 'vue'
import { t } from '../../i18n/vi'
import UiField from '../../shared/UiField.vue'
import { formatOptions, renderPreview, type Destination } from './editor'
import type { Account, State } from '../../api'
const model = defineModel<Destination>({ required: true })
const props = defineProps<{ state: State; account: Account; title: string; body: string }>()
const platform = computed(() => props.state.platforms.find((p) => p.id === props.account.platform)),
  available = computed(() => platform.value?.automatic?.includes(model.value.format))
function chooseFormat(e: Event) {
  const selected = (e.target as HTMLSelectElement).value
  model.value = {
    ...model.value,
    format: selected,
    mode: platform.value?.automatic?.includes(selected) ? model.value.mode : 'manual',
  }
}
</script>
<template>
  <fieldset class="subform">
    <label class="checkline"
      ><input type="checkbox" v-model="model.enabled" /><strong>{{ account.name }}</strong
      ><small>{{ platform?.name || account.platform }}</small></label
    >
    <div v-if="model.enabled" class="target-more stack">
      <div class="grid2">
        <UiField :label="t.format"
          ><select :value="model.format" @change="chooseFormat">
            <option v-for="f in formatOptions(state, account.platform)" :key="f.id" :value="f.id">
              {{ f.name }}
            </option>
          </select></UiField
        ><UiField :label="t.mode"
          ><select v-model="model.mode">
            <option value="manual">{{ t.manual }}</option>
            <option v-if="available" value="api">{{ t.api }}</option>
          </select></UiField
        >
      </div>
      <UiField v-if="/reply|comment/.test(model.format)" :label="t.replyTo"
        ><input v-model="model.replyTo"
      /></UiField>
      <details>
        <summary>{{ t.override }}</summary>
        <div class="target-more stack">
          <UiField :label="t.body" :hint="t.inherit">
            <textarea v-model="model.override" rows="2" /></UiField
          ><UiField :label="t.mediaUrl" :hint="t.inherit"><input v-model="model.mediaUrl" /></UiField>
          <div v-if="body || model.override">
            <h3>{{ t.preview }}</h3>
            <p class="preview">{{ renderPreview(state, account, title, body, model.override) }}</p>
          </div>
        </div>
      </details>
    </div>
  </fieldset>
</template>
