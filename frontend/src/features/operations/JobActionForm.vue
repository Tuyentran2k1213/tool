<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMutation } from '@tanstack/vue-query'
import { t } from '../../i18n/vi'
import { opsText as m } from '../../i18n/operations'
import { ApiError, request, safeUrl, type Id } from '../../api'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
import {
  canVerify,
  MIN_NOTE_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_REMOTE_LENGTH,
  type Decision,
  type JobAction,
} from './model'
const props = defineProps<{
  action: JobAction
  id: Id
  revision: number
  title: string
  accountName: string
  accountUrl?: string
  admin: boolean
}>()
const emit = defineEmits<{ saved: []; close: []; conflict: [] }>()
const decision = ref<Decision | ''>(''),
  note = ref(''),
  remoteId = ref(''),
  verified = ref(false)
watch(decision, () => {
  verified.value = false
})
const valid = computed(
  () =>
    props.action !== 'reconcile' ||
    canVerify({
      decision: decision.value,
      note: note.value,
      verified: verified.value,
      admin: props.admin,
    }),
)
const mutation = useMutation({
  mutationFn: () => {
    const payload =
      props.action === 'reconcile'
        ? {
            id: props.id,
            expectedRevision: props.revision,
            decision: decision.value,
            note: note.value.trim(),
            ...(decision.value === 'published' && remoteId.value.trim()
              ? { remoteId: remoteId.value.trim() }
              : {}),
          }
        : { id: props.id }
    return request('targets/' + props.action, payload)
  },
  onSuccess: () => emit('saved'),
  onError: (e) => {
    if (e instanceof ApiError && e.status === 409) emit('conflict')
  },
})
function submit() {
  if (valid.value && !mutation.isPending.value) mutation.mutate()
}
</script>
<template>
  <form class="stack" @submit.prevent="submit">
    <fieldset class="stack form-fields" :disabled="mutation.isPending.value">
      <div>
        <h3>{{ title }}</h3>
        <small>{{ accountName }}</small>
      </div>
      <template v-if="action === 'reconcile'">
        <a v-if="safeUrl(accountUrl)" :href="safeUrl(accountUrl)" target="_blank" rel="noreferrer">{{
          t.openChannel
        }}</a>
        <UiField :label="m.decision"
          ><select v-model="decision" required>
            <option value="" disabled>{{ m.choose }}</option>
            <option value="published">{{ m.published }}</option>
            <option v-if="admin" value="not_published">{{ m.missing }}</option>
          </select></UiField
        >
        <p v-if="decision === 'not_published'" class="notice">{{ m.negativeHint }}</p>
        <UiField :label="m.note" :hint="m.noteHint">
          <textarea v-model="note" :minlength="MIN_NOTE_LENGTH" :maxlength="MAX_NOTE_LENGTH" required />
        </UiField>
        <UiField v-if="decision === 'published'" :label="m.remote"
          ><input v-model="remoteId" :maxlength="MAX_REMOTE_LENGTH"
        /></UiField>
        <label class="checkline"
          ><input v-model="verified" type="checkbox" required />{{ m.verified }}</label
        >
      </template>
      <p v-else class="notice">{{ action === 'cancel' ? m.cancelHint : m.retryHint }}</p>
    </fieldset>
    <p v-if="mutation.error.value" role="alert" class="form-error">
      {{ mutation.error.value.message }}
    </p>
    <div class="modal-foot">
      <UiButton :disabled="mutation.isPending.value" @click="emit('close')">{{ t.close }}</UiButton
      ><UiButton
        type="submit"
        :primary="action !== 'cancel'"
        :danger="action === 'cancel'"
        :disabled="!valid || mutation.isPending.value"
        >{{
          action === 'reconcile' ? m.submitDecision : action === 'cancel' ? m.cancel : m.retry
        }}</UiButton
      >
    </div>
  </form>
</template>
