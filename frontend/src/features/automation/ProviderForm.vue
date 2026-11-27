<script setup lang="ts">
import { ref } from 'vue'
import { Field } from 'vee-validate'
import { z } from 'zod'
import { t } from '../../i18n/vi'
import { automationText as m } from '../../i18n/automation'
import { request } from '../../api'
import SaveForm from '../../settings/SaveForm.vue'
import { required, read, type FormValues } from '../../settings/model'
import UiField from '../../shared/UiField.vue'
import type { Provider, ProviderConfig } from './model'
const props = defineProps<{ provider: Provider; config?: ProviderConfig }>()
const emit = defineEmits<{ saved: [] }>()
const key = ref(''),
  remove = ref(false)
const schema = z.object({ model: required(200), limit: z.coerce.number().int().min(1).max(1000) })
async function save(v: FormValues) {
  await request('automation/ai', {
    provider: props.provider.id,
    model: read(v, 'model').trim(),
    limit: Number(v.limit),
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
    ><p class="notice">{{ provider.local ? m.localAI : m.needsKey }}</p>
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
