<script setup lang="ts">
import { ref, computed } from 'vue'
import { Form } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import type { ZodTypeAny } from 'zod'
import { t } from '../i18n/vi'
import UiButton from '../shared/UiButton.vue'
import { errorText, type FormValues } from './model'

const props = defineProps<{
  schema: ZodTypeAny
  initial?: FormValues
  save: (data: FormValues) => Promise<void>
  label?: string
}>()
const schema = computed(() => toTypedSchema(props.schema))
const error = ref('')
async function submit(values: FormValues) {
  error.value = ''
  try {
    await props.save(values)
  } catch (e) {
    error.value = errorText(e)
  }
}
</script>
<template>
  <Form
    class="stack"
    :validation-schema="schema"
    :initial-values="initial"
    @submit="submit"
    v-slot="{ errors, isSubmitting, submitCount, values, setFieldValue }"
  >
    <slot :values="values" :set-field-value="setFieldValue" />
    <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    <div v-if="submitCount && Object.keys(errors).length" role="alert" class="form-error">
      <p v-for="(message, key) in errors" :key="key">{{ message }}</p>
    </div>
    <div class="actions">
      <UiButton type="submit" primary :disabled="isSubmitting">{{
        isSubmitting ? t.loading : label || t.save
      }}</UiButton>
    </div>
  </Form>
</template>
