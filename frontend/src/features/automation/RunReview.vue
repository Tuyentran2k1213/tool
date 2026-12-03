<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation } from '@tanstack/vue-query'
import { equal, request, safeUrl, mediaLink, localInput, type State } from '../../api'
import { dailyThreads } from '../../i18n/dailyThreads'
import { stamp, ticket, type Draft } from '../planner/model'
import { p } from '../../i18n/planner'
import { t, formatName } from '../../i18n/vi'
import { automationText as m } from '../../i18n/automation'
import MediaPreview from './MediaPreview.vue'
import { backgroundsText } from '../../i18n/backgrounds'
import UiButton from '../../shared/UiButton.vue'
import UiField from '../../shared/UiField.vue'
import { dateOrBlank, type Run } from './model'
const props = defineProps<{
    run: Run
    state: State
    admin: boolean
    accountSlots?: boolean
    readOnly?: boolean
    proposal?: Draft
  }>(),
  emit = defineEmits<{ saved: [] }>()
const edit = ref(props.run.targets?.map((v) => ({ ...v, body: v.body || v.text || '' })) || []),
  when = ref(
    props.run.suggestedAt && !props.proposal && !props.accountSlots
      ? localInput(new Date(props.run.suggestedAt))
      : '',
  ),
  title = ref(props.run.title || ''),
  selected = ref<'' | 'approve' | 'reject' | 'retry'>('')
const reviewing = computed(
  () => props.run.status === 'review' && !props.readOnly && (!props.run.planned || !!props.proposal),
)
const reelStyle = computed(() => props.run.targets?.[0]?.reelStyle)
const ending = ref(reelStyle.value?.outro || '')
const dirtyEnding = computed(() => ending.value.trim() !== (reelStyle.value?.outro || ''))
const renderEnding = useMutation({
  mutationFn: () =>
    request('automation/reel-outro', {
      id: props.run.id,
      outro: ending.value.trim(),
      expectedMediaUrl: props.run.mediaUrl,
    }),
  onSuccess: () => emit('saved'),
})
const retryable = computed(
  () => props.admin && (props.run.status === 'failed' || (reviewing.value && props.run.outdated)),
)
const download = (v?: string) =>
  mediaLink(v) ||
  (v?.startsWith('/api/media/') && /^\/api\/media\/[a-zA-Z0-9_-]+$/.test(v) ? v : undefined)
const mutation = useMutation({
  mutationFn: async () => {
    const decision = selected.value
    if (decision === 'retry' && props.admin) return request('automation/retry', { id: props.run.id })
    if (!decision || !reviewing.value) throw Error(t.required)
    if (decision === 'reject') return request('automation/review', { id: props.run.id, decision })
    const at = when.value ? new Date(when.value) : null
    if (at && (!Number.isFinite(+at) || +at <= Date.now())) throw Error(t.needTime)
    if (dirtyEnding.value) throw Error(dailyThreads.endingChanged)
    if (props.proposal)
      return request('automation/plan-approve', {
        items: [
          {
            ...ticket(props.proposal),
            title: title.value,
            targets: edit.value.map((v) => ({
              accountId: v.accountId,
              format: v.format,
              body: v.body,
            })),
          },
        ],
      })
    return request('automation/review', {
      id: props.run.id,
      decision,
      title: title.value,
      expectedMediaUrl: props.run.mediaUrl,
      targets: edit.value.map((v) => ({ accountId: v.accountId, format: v.format, body: v.body })),
      ...(at ? { scheduledAt: at.toISOString() } : {}),
    })
  },
  onSuccess: () => emit('saved'),
})
function send() {
  if (!mutation.isPending.value) mutation.mutate()
}
</script>
<template>
  <form class="stack" @submit.prevent="send">
    <div class="between wrap">
      <span class="pill">{{
        m.statuses[run.status as keyof typeof m.statuses] || run.status
      }}</span><small>{{ dateOrBlank(run.createdAt) }}</small>
    </div>
    <a v-if="safeUrl(run.sourceUrl)" :href="safeUrl(run.sourceUrl)" target="_blank" rel="noreferrer">{{
      m.sourceLink
    }}</a>
    <p v-if="reviewing && run.outdated" class="notice">{{ m.staleReview }}</p>
    <p v-if="run.detail || run.error" class="notice">{{ run.detail || run.error }}</p>
    <div v-if="run.mediaUrl" class="stack">
      <h3>{{ m.reviewMedia }}</h3>
      <p v-if="run.targets?.[0]?.backgroundLabel">
        {{ backgroundsText.chosen }} · {{ run.targets[0].backgroundLabel }}
      </p>
      <p v-if="run.targets?.[0]?.rankedCommentCount">
        {{ dailyThreads.count(run.targets[0].rankedCommentCount) }}
      </p>
      <p v-if="reelStyle && reelStyle.screenMode !== 'cards'">
        {{ dailyThreads.captured(reelStyle.captured, reelStyle.total) }}
      </p>
      <p v-if="reelStyle?.speakerPlan?.length">
        {{ dailyThreads.heard }} · {{ reelStyle.speakerPlan.join(' → ') }}
      </p>
      <MediaPreview :value="run.mediaUrl" />
      <template v-if="reviewing && admin && !run.outdated && reelStyle"
        ><UiField :label="dailyThreads.editEnding">
          <textarea v-model="ending" maxlength="240" rows="2" />
        </UiField>
        <UiButton
          v-if="dirtyEnding"
          :disabled="renderEnding.isPending.value"
          @click="renderEnding.mutate()"
          >{{ dailyThreads.renderEnding }}</UiButton
        >
        <p v-if="renderEnding.error.value" role="alert">
          {{ renderEnding.error.value.message }}
        </p></template
      >
      <a v-if="run.mediaUrl.startsWith('local:')" :href="download(run.mediaUrl)" download>{{
        m.downloadResult
      }}</a>
    </div>
    <a
      v-if="download(run.subtitleUrl)"
      :href="download(run.subtitleUrl)"
      target="_blank"
      rel="noreferrer"
      >{{ m.subtitle }}</a
    >
    <template v-if="reviewing"
      ><UiField :label="t.title"><input v-model.trim="title" maxlength="240" required /></UiField>
      <p v-if="!accountSlots" class="hint">{{ m.reviewedHint }}</p></template
    >
    <div v-if="edit.length">
      <h3>{{ m.output }}</h3>
      <div v-for="(x, i) in edit" :key="i" class="subform stack">
        <strong
          >{{ state.accounts.find((a) => equal(a.id, x.accountId))?.name || t.unknownAccount }} ·
          {{ formatName(x.format || 'text') }}</strong
        ><UiField v-if="reviewing" :label="m.editBody"><textarea v-model="x.body" rows="3" /></UiField>
        <p v-else class="preview">{{ x.body }}</p>
        <small v-if="x.scheduledAt">{{ m.assignedTime }} · {{ stamp(x.scheduledAt) }}</small>
        <MediaPreview v-if="x.mediaUrl && x.mediaUrl !== run.mediaUrl" :value="x.mediaUrl" />
      </div>
    </div>
    <p v-if="!proposal && run.planned && run.status === 'review'" class="notice">
      {{ p.plannedReview }}
    </p>
    <p v-if="proposal" class="notice">
      {{ proposal.plannedAt ? p.planned + ' · ' + stamp(proposal.plannedAt) : p[proposal.reason] }}
    </p>
    <p v-else-if="accountSlots && reviewing" class="notice">{{ m.slotReview }}</p>
    <UiField
      v-else-if="reviewing && !run.planned"
      :label="m.when"
      :hint="t.tz + ' · ' + Intl.DateTimeFormat().resolvedOptions().timeZone"
      ><input type="datetime-local" v-model="when"
    /></UiField>
    <p v-if="mutation.error.value" role="alert" class="form-error">
      {{ mutation.error.value.message }}
    </p>
    <div v-if="reviewing || retryable" class="modal-foot">
      <template v-if="selected"
        ><p class="notice">
          {{ selected === 'reject' ? m.rejectAsk : selected === 'retry' ? m.retryHint : m.reviewHint }}
        </p>
        <UiButton :disabled="mutation.isPending.value" @click="selected = ''">{{
          t.cancel
        }}</UiButton><UiButton
          :primary="selected !== 'reject'"
          :danger="selected === 'reject'"
          type="submit"
          :disabled="mutation.isPending.value"
          >{{
            selected === 'approve' ? m.reviewSubmit : selected === 'retry' ? m.retrySubmit : m.reject
          }}</UiButton
        ></template
      ><template v-else
        ><UiButton v-if="reviewing" danger @click="selected = 'reject'">{{ m.reject }}</UiButton
        ><UiButton
          v-if="reviewing && !run.outdated && (proposal ? proposal.plannedAt : !run.planned)"
          primary
          :disabled="dirtyEnding || renderEnding.isPending.value"
          @click="selected = 'approve'"
          >{{ m.approveLabel }}</UiButton
        ><UiButton v-if="retryable" @click="selected = 'retry'">{{ m.retry }}</UiButton></template
      >
    </div>
  </form>
</template>
