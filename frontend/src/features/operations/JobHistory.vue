<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { request, type Id } from '../../api'
import { t } from '../../i18n/vi'
import { opsText as m } from '../../i18n/operations'
import { timeLabel, type HistoryResult } from './model'
import UiButton from '../../shared/UiButton.vue'
import UiStatus from '../../shared/UiStatus.vue'
const props = defineProps<{ id: Id; space: Id; user: Id; revision: number }>()
const query = useQuery({
  queryKey: computed(() => ['workspace', props.space, props.user, 'history', props.id, props.revision]),
  queryFn: () => request<HistoryResult>('operations/' + encodeURIComponent(props.id) + '/history'),
  retry: false,
})
</script>
<template>
  <div class="op-history">
    <h3>{{ m.history }}</h3>
    <p v-if="query.isPending.value" role="status">{{ t.loading }}</p>
    <div v-else-if="query.error.value" role="alert" class="form-error">
      {{ query.error.value.message }} <UiButton @click="query.refetch()">{{ t.retry }}</UiButton>
    </div>
    <template v-else
      ><p v-if="!query.data.value?.events.length">{{ m.noEvents }}</p>
      <ol v-else>
        <li v-for="(event, index) in query.data.value.events" :key="index">
          <div class="between wrap">
            <strong>{{ m.events[event.kind as keyof typeof m.events] || event.kind }}</strong><UiStatus
              :value="event.status"
            />
          </div>
          <p v-if="event.detail">{{ event.detail }}</p>
          <small
            >{{ timeLabel(event.at)
            }}<template v-if="event.actorName"> · {{ event.actorName }}</template></small
          >
        </li>
      </ol>
      <small v-if="query.data.value?.truncated">{{ m.truncated }}</small></template
    >
  </div>
</template>
