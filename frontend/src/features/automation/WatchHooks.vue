<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMutation } from '@tanstack/vue-query'
import { request } from '../../api'
import { watchText as m } from '../../i18n/watch'
import { t } from '../../i18n/vi'
import UiField from '../../shared/UiField.vue'
import UiButton from '../../shared/UiButton.vue'
type Kind = 'x' | 'facebook'
const props = defineProps<{ wid: string; hooks: Record<Kind, boolean> }>()
const emit = defineEmits<{ saved: [] }>()
const kind = ref<Kind>('x'),
  secret = ref(''),
  verifyToken = ref(''),
  notice = ref('')
const callback = computed(
  () => location.origin + '/hooks/watch/' + kind.value + '/' + encodeURIComponent(props.wid),
)
const save = useMutation({
  mutationFn: (disable: boolean) =>
    request('watch/hooks', {
      kind: kind.value,
      secret: secret.value,
      verifyToken: verifyToken.value,
      disable,
    }),
  onSuccess: (_, disable) => {
    secret.value = ''
    verifyToken.value = ''
    notice.value = disable ? m.removed : m.saved
    emit('saved')
  },
})
watch(kind, () => {
  secret.value = ''
  verifyToken.value = ''
  notice.value = ''
  save.reset()
})
</script>
<template>
  <details class="panel">
    <summary>{{ m.setup }}</summary>
    <form class="stack" @submit.prevent="save.mutate(false)">
      <p>{{ m.hookInfo }}</p>
      <UiField :label="m.platform"
        ><select v-model="kind" :disabled="save.isPending.value">
          <option value="x">{{ m.x }}</option>
          <option value="facebook">{{ m.facebook }}</option>
        </select></UiField
      ><span>{{ hooks[kind] ? m.on : m.off }}</span
      ><UiField :label="m.callback"
        ><input
          readonly
          :value="callback"
          @focus="($event.target as HTMLInputElement).select()" /></UiField
      ><UiField :label="m.secret"
        ><input
          v-model="secret"
          type="password"
          autocomplete="new-password"
          required
          minlength="16" /></UiField
      ><UiField v-if="kind === 'facebook'" :label="m.token"
        ><input
          v-model="verifyToken"
          type="password"
          autocomplete="new-password"
          required
          minlength="16"
      /></UiField>
      <a
        :href="
          kind === 'x'
            ? 'https://docs.x.com/x-api/activity/quickstart'
            : 'https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-pages/'
        "
        target="_blank"
        rel="noreferrer"
        >{{ m.guide }}</a
      >
      <p v-if="save.error.value" class="form-error" role="alert">{{ save.error.value.message }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <div class="actions">
        <UiButton primary type="submit" :disabled="save.isPending.value">{{
          t.save
        }}</UiButton><UiButton
          v-if="hooks[kind]"
          :disabled="save.isPending.value"
          @click="save.mutate(true)"
          >{{ m.disable }}</UiButton
        >
      </div>
    </form>
  </details>
</template>
