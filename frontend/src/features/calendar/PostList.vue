<script setup lang="ts">
import { t } from '../../i18n/vi'
import { dateLabel, equal, type Post, type State } from '../../api'
import UiItem from '../../shared/UiItem.vue'
import UiStatus from '../../shared/UiStatus.vue'
import UiEmpty from '../../shared/UiEmpty.vue'
import UiIcon from '../../shared/UiIcon.vue'
const props = defineProps<{ posts: Post[]; state: State; empty: string; desc?: string }>()
defineEmits<{ open: [p: Post] }>()
function metadata(p: Post) {
  return [
    p.scheduledAt ? dateLabel(new Date(p.scheduledAt)) : t.draft,
    ...p.targets.map((j) => props.state.accounts.find((a) => equal(a.id, j.accountId))?.name),
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>
<template>
  <UiEmpty v-if="!posts.length" icon="calendar" :title="empty" :desc="desc" />
  <div v-else class="list">
    <UiItem v-for="p in posts" :key="p.id" :title="p.title" :meta="metadata(p)" icon="file"
      ><UiStatus v-for="s in [...new Set(p.targets.map((j) => j.status))]" :key="s" :value="s" /><button
        class="icon-only"
        :aria-label="t.details + ' · ' + p.title"
        @click="$emit('open', p)"
      >
        <UiIcon name="next" /></button
    ></UiItem>
  </div>
</template>
