<script setup lang="ts">
import { opsText } from '../../i18n/operations'
import { useMutation } from '@tanstack/vue-query'
import { t, formatName } from '../../i18n/vi'
import {
  equal,
  mediaLink,
  request,
  dateLabel,
  safeUrl,
  type Post,
  type State,
  type Id,
} from '../../api'
import UiButton from '../../shared/UiButton.vue'
import UiCopy from '../../shared/UiCopy.vue'
import UiStatus from '../../shared/UiStatus.vue'
const props = defineProps<{ post: Post; state: State }>()
const emit = defineEmits<{ edit: []; saved: []; operations: [accountId: Id] }>()
const account = (id: Id) => props.state.accounts.find((a) => equal(a.id, id))
const action = useMutation({
  mutationFn: (x: { route: string; id: Id }) => request(x.route, { id: x.id }),
  onSuccess: () => emit('saved'),
})
function confirmAction(route: string, id: Id, message: string) {
  if (!action.isPending.value && window.confirm(message)) action.mutate({ route, id })
}
</script>
<template>
  <div class="stack">
    <small>{{ post.scheduledAt ? dateLabel(new Date(post.scheduledAt)) : t.draft }}</small>
    <p v-if="post.body" class="preview">{{ post.body }}</p>
    <a
      v-if="safeUrl(post.sourceUrl)"
      :href="safeUrl(post.sourceUrl)"
      target="_blank"
      rel="noreferrer"
      >{{ t.sourceUrl }}</a
    >
    <section v-for="(j, i) in post.targets" :key="j.id || i" class="subform stack">
      <div class="between wrap">
        <h3>{{ account(j.accountId)?.name || t.unknownAccount }} · {{ formatName(j.format) }}</h3>
        <UiStatus :value="j.status" />
      </div>
      <p v-if="j.body" class="preview">{{ j.body }}</p>
      <p v-if="j.detail" class="notice">{{ j.detail }}</p>
      <div class="actions">
        <a
          v-if="j.mode === 'manual' && account(j.accountId)?.platform.startsWith('facebook_')"
          class="btn"
          href="https://www.facebook.com/login/"
          target="_blank"
          rel="noopener noreferrer"
          >{{ t.facebookLogin }}</a
        >
        <UiCopy v-if="j.body" :value="j.body" /><a
          v-if="mediaLink(j.mediaUrl)"
          class="btn"
          :href="mediaLink(j.mediaUrl)"
          target="_blank"
          rel="noreferrer"
          >{{ t.download }}</a
        ><a
          v-if="safeUrl(account(j.accountId)?.url)"
          class="btn"
          :href="safeUrl(account(j.accountId)?.url)"
          target="_blank"
          rel="noreferrer"
          >{{ t.openChannel }}</a
        ><UiButton
          v-if="j.status === 'awaiting_manual'"
          primary
          :disabled="action.isPending.value"
          @click="confirmAction('targets/confirm', j.id, t.confirmRemote)"
          >{{ t.confirm }}</UiButton
        ><UiButton
          v-if="j.status === 'needs_review'"
          primary
          @click="emit('operations', j.accountId)"
          >{{ opsText.reconcile }}</UiButton
        ><UiButton
          v-if="!j.committed && ['scheduled', 'awaiting_manual', 'failed'].includes(j.status)"
          danger
          :disabled="action.isPending.value"
          @click="confirmAction('targets/cancel', j.id, t.cancelAsk)"
          >{{ t.cancelTarget }}</UiButton
        ><UiButton
          v-if="j.status === 'failed' && !j.committed"
          :disabled="action.isPending.value"
          @click="action.mutate({ route: 'targets/retry', id: j.id })"
          >{{ t.retry }}</UiButton
        >
      </div>
    </section>
    <p v-if="action.error.value" class="form-error" role="alert">{{ action.error.value.message }}</p>
    <div class="actions">
      <UiButton
        v-if="
          post.targets.every(
            (j) =>
              !j.committed &&
              ['draft', 'scheduled', 'awaiting_manual', 'failed', 'cancelled'].includes(j.status),
          )
        "
        icon="edit"
        @click="emit('edit')"
        >{{ t.edit }}</UiButton><UiButton
        v-if="
          post.scheduledAt &&
          post.targets.every(
            (j) => !j.committed && ['scheduled', 'awaiting_manual', 'failed'].includes(j.status),
          )
        "
        danger
        :disabled="action.isPending.value"
        @click="confirmAction('posts/cancel', post.id, t.cancelAsk)"
        >{{ t.cancelPost }}</UiButton
      >
    </div>
  </div>
</template>
