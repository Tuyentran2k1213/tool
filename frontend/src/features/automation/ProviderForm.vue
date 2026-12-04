<script setup lang="ts">
import { computed, ref } from 'vue'
import { Field } from 'vee-validate'
import { z } from 'zod'
import { t } from '../../i18n/vi'
import { automationText as m } from '../../i18n/automation'
import { request, type Device } from '../../api'
import SaveForm from '../../settings/SaveForm.vue'
import { required, read, type FormValues } from '../../settings/model'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
import type { Provider, ProviderConfig } from './model'
const props = defineProps<{ provider: Provider; config?: ProviderConfig; devices?: Device[] }>()
const engine = ref(props.config?.engine || 'ollama')
const deviceId = ref(props.config?.deviceId || '')
const machine = computed(() => props.devices?.find((d) => d.id === deviceId.value))
const qwen4Model = 'qwen4:35b-a3b'
const examples: Record<string, string> = {
  assisted: 'manual',
  codex: 'default',
  hermes: 'hermes-agent',
  ollama: 'qwen3:4b',
}
const exampleModel = computed(() => examples[engine.value] || 'ten-model')
const emit = defineEmits<{ saved: [] }>()
function chooseEngine(event: Event, setFieldValue: (field: string, value: string) => void) {
  const selected = (event.target as HTMLSelectElement).value
  engine.value = selected
  setFieldValue(
    'model',
    selected === props.config?.engine ? props.config.model : examples[selected] || '',
  )
}
function workerCommand(value: unknown) {
  const model = typeof value === 'string' && /^[\w./:-]+$/.test(value) ? value : exampleModel.value
  return [
    machine.value?.platform === 'windows' ? '.\\kenh-agent.exe' : './kenh-agent',
    'ai',
    engine.value,
    model,
  ].join(' ')
}
const key = ref(''),
  remove = ref(false)
const schema = z.object({ model: required(200), limit: z.coerce.number().int().min(1).max(1000) })
async function save(v: FormValues) {
  await request('automation/ai', {
    provider: props.provider.id,
    model: read(v, 'model').trim(),
    limit: Number(v.limit),
    ...(props.provider.id === 'agent' ? { engine: engine.value, deviceId: deviceId.value } : {}),
    ...(props.provider.needsKey
      ? remove.value
        ? { secret: null }
        : key.value
          ? { secret: key.value }
          : {}
      : {}),
  })
  key.value = ''
  emit('saved')
}
</script>
<template>
  <SaveForm
    :schema="schema"
    :save="save"
    :initial="{ model: config?.model || '', limit: config?.limit || 20 }"
    v-slot="{ values, setFieldValue }"
    ><p class="notice">
      {{ provider.id === 'agent' ? m.agentDesc : provider.local ? m.localAI : m.needsKey }}
    </p>
    <template v-if="provider.id === 'agent'">
      <UiField :label="m.deviceAI"
        ><select required v-model="deviceId">
          <option value="" disabled>{{ m.deviceAI }}</option>
          <option v-for="d in devices?.filter((d) => !d.pending)" :key="d.id" :value="d.id">
            {{ d.name }}
          </option>
        </select></UiField
      >
      <UiField :label="m.workerEngine"
        ><select :value="engine" @change="chooseEngine($event, setFieldValue)">
          <option value="ollama">{{ m.ollamaEngine }}</option>
          <option value="lmstudio">{{ m.lmstudioEngine }}</option>
          <option value="hermes">{{ m.hermesEngine }}</option>
          <option value="codex">{{ m.codexEngine }}</option>
          <option value="assisted">{{ m.assisted }}</option>
        </select></UiField
      >
      <div v-if="engine === 'ollama' || engine === 'lmstudio'" class="stack">
        <div>
          <UiButton @click="setFieldValue('model', qwen4Model)">{{ m.chooseQwen4 }}</UiButton>
        </div>
        <template v-if="values.model === qwen4Model">
          <p class="hint">{{ engine === 'ollama' ? m.qwen4Ollama : m.qwen4Llama }}</p>
          <a
            href="https://github.com/Tuyentran2k1213/tool/blob/main/docs/QWEN4.md"
            target="_blank"
            rel="noreferrer"
            >{{ m.qwen4Guide }}</a
          >
        </template>
      </div>
      <p>{{ m.agentSetup }}</p>
      <template v-if="engine === 'hermes'"
        ><p class="hint">{{ m.hermesSetup }}</p>
        <a
          href="https://github.com/Tuyentran2k1213/tool/blob/main/docs/HERMES.md"
          target="_blank"
          rel="noreferrer"
          >{{ m.hermesGuide }}</a
        >
      </template>
      <code>{{ workerCommand(values.model) }}</code>
      <p role="status">
        {{
          machine?.aiWorker?.engine === engine && machine.aiWorker.model === values?.model
            ? m.workerReady
            : m.workerMissing
        }}
      </p>
    </template>
    <UiField :label="m.model" :hint="m.providerHint"
      ><Field name="model" required maxlength="200" /></UiField
    ><UiField :label="m.providerLimit" :hint="m.callCapHint"
      ><Field name="limit" type="number" min="1" max="1000" required
    /></UiField>
    <template v-if="provider.needsKey"
      ><UiField :label="m.aiKey + (config?.hasKey ? ' · ' + m.hasKey : '')" :hint="m.keepKey"
        ><input v-model="key" type="password" autocomplete="new-password" :disabled="remove" /></UiField
      ><label v-if="config?.hasKey" class="checkline"
        ><input v-model="remove" type="checkbox" />{{ t.removeSecret }}</label
      ></template
    ></SaveForm
  >
</template>
