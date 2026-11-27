<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import { t } from '../../i18n/vi'
import { equal, localInput, request, upload, type Post, type State } from '../../api'
import { UI } from '../../limits'
import { editTarget, buildTargets } from './editor'
import AccountTarget from './AccountTarget.vue'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
const props = defineProps<{ state: State; post?: Post; date: Date; admin: boolean }>()
const emit = defineEmits<{ saved: []; account: [] }>()
const initial = new Date(props.date)
initial.setHours(18, 0, 0, 0)
if (initial.getTime() < Date.now()) initial.setTime(Date.now() + UI.hourMs)
const { defineField, handleSubmit, errors } = useForm({
  validationSchema: toTypedSchema(
    z.object({
      title: z.string().trim().min(1, t.required).max(240),
      body: z.string().max(30000),
      sourceUrl: z.union([z.string().url(t.invalidUrl), z.literal('')]),
    }),
  ),
  initialValues: {
    title: props.post?.title || '',
    body: props.post?.body || '',
    sourceUrl: props.post?.sourceUrl || '',
  },
})
const [title] = defineField('title'),
  [body] = defineField('body'),
  [sourceUrl] = defineField('sourceUrl')
const targets = ref(
  props.state.accounts.map((a) =>
    editTarget(
      props.state,
      a,
      props.post?.targets.find((j) => equal(j.accountId, a.id)),
      props.post?.body,
    ),
  ),
)
const editAccounts = [...props.state.accounts]
const commonMedia = ref(''),
  fileName = ref(''),
  when = ref(localInput(props.post?.scheduledAt ? new Date(props.post.scheduledAt) : initial)),
  planned = ref(!!props.post?.scheduledAt),
  count = ref(1),
  days = ref(1),
  error = ref(''),
  requestKey = ref({ body: '', key: '' })
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
const send = useMutation({
  mutationFn: (data: Record<string, unknown>) => request('posts', data),
  onSuccess: () => emit('saved'),
})
const file = useMutation({
  mutationFn: upload,
  onSuccess: (item) => {
    commonMedia.value = item.url
    fileName.value = item.name
  },
})
async function selectFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) file.mutate(f)
}
const save = handleSubmit(async (data) => {
  if (send.isPending.value || file.isPending.value) return
  error.value = ''
  const selected = buildTargets(props.state, targets.value, commonMedia.value)
  if (planned.value && !selected.length) {
    error.value = t.needTarget
    return
  }
  const at = planned.value ? new Date(when.value) : null
  if (at && (!Number.isFinite(+at) || +at < Date.now())) {
    error.value = t.needTime
    return
  }
  const payload = {
    ...data,
    id: props.post?.id,
    scheduledAt: at?.toISOString() || null,
    repeatCount: planned.value ? count.value : 1,
    repeatDays: planned.value ? days.value : 1,
    targets: selected,
  }
  const serialized = JSON.stringify(payload)
  if (requestKey.value.body !== serialized)
    requestKey.value = { body: serialized, key: crypto.randomUUID() }
  send.mutate({ ...payload, clientRequestId: requestKey.value.key })
})
const feedback = computed(
  () =>
    error.value ||
    Object.values(errors.value)[0] ||
    send.error.value?.message ||
    file.error.value?.message,
)
</script>
<template>
  <form class="stack" @submit="save">
    <fieldset class="form-fields stack" :disabled="send.isPending.value">
      <UiField :label="t.title"><input v-model="title" maxlength="240" required /></UiField
      ><UiField :label="t.body"><textarea v-model="body" rows="4" /></UiField
      ><UiField :label="t.sourceUrl"><input v-model="sourceUrl" type="url" /></UiField
      ><UiField :label="t.mediaUrl"><input v-model="commonMedia" /></UiField
      ><UiField :label="t.upload" :hint="fileName"
        ><input type="file" :disabled="file.isPending.value" @change="selectFile" /></UiField
      ><small v-if="file.isPending.value" role="status">{{ t.loading }}</small>
      <div>
        <h3>{{ t.targets }}</h3>
        <p class="hint">{{ t.targetHelp }}</p>
      </div>
      <p v-if="!state.accounts.length" class="notice">
        {{ t.accountSetup }}
        <UiButton v-if="admin" @click="emit('account')">{{ t.newAccount }}</UiButton>
      </p>
      <AccountTarget
        v-for="(a, i) in editAccounts"
        :key="a.id"
        v-model="targets[i]"
        :account="a"
        :state="state"
        :title="title || ''"
        :body="body || ''"
      />
      <label class="checkline"><input v-model="planned" type="checkbox" />{{ t.schedule }}</label
      ><template v-if="planned"
        ><UiField :label="t.when" :hint="t.tz + ' · ' + timezone"
          ><input v-model="when" type="datetime-local" required
        /></UiField>
        <div class="grid2">
          <UiField :label="t.repeatCount"
            ><input
              v-model.number="count"
              type="number"
              min="1"
              max="52"
              :readonly="!!post"
              required /></UiField
          ><UiField :label="t.repeatDays"
            ><input v-model.number="days" type="number" min="1" max="365" required
          /></UiField></div
      ></template>
    </fieldset>
    <p v-if="feedback" role="alert" class="form-error">{{ feedback }}</p>
    <div class="modal-foot">
      <UiButton primary type="submit" :disabled="send.isPending.value || file.isPending.value">{{
        planned ? t.schedule : t.draftSave
      }}</UiButton>
    </div>
  </form>
</template>
