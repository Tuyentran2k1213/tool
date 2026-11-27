<script setup lang="ts">
import { computed } from 'vue'
import { t } from '../../i18n/vi'
import { dayKey, dateLabel, type State, type Post } from '../../api'
import UiButton from '../../shared/UiButton.vue'
import UiEmpty from '../../shared/UiEmpty.vue'
import UiIcon from '../../shared/UiIcon.vue'
import PostList from './PostList.vue'
const props = defineProps<{ state: State; day: Date }>(),
  emit = defineEmits<{ day: [v: Date]; open: [p: Post]; compose: [] }>()
const dates = computed(() => {
  const monday = new Date(props.day)
  monday.setHours(12, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday)
    d.setDate(d.getDate() + i)
    return d
  })
})
const group = computed(() => {
  const g = new Map<string, Post[]>()
  for (const p of props.state.posts) {
    if (p.scheduledAt) {
      const k = dayKey(new Date(p.scheduledAt))
      g.set(k, [...(g.get(k) || []), p])
    }
  }
  for (const posts of g.values()) posts.sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!))
  return g
})
const active = computed(() => group.value.get(dayKey(props.day)) || []),
  metrics = computed(() => [
    {
      name: t.planned,
      value: props.state.posts.filter((p) => p.targets.some((j) => j.status === 'scheduled')).length,
      icon: 'calendar',
    },
    {
      name: t.toConfirm,
      value: props.state.posts
        .flatMap((p) => p.targets)
        .filter((j) => ['awaiting_manual', 'needs_review'].includes(j.status)).length,
      icon: 'clock',
    },
    { name: t.channelCount, value: props.state.accounts.length, icon: 'accounts' },
  ])
function move(n: number) {
  const d = new Date(props.day)
  d.setDate(d.getDate() + n)
  emit('day', d)
}
</script>
<template>
  <div class="metrics">
    <div v-for="m in metrics" :key="m.name" class="metric">
      <span class="metric-label"><UiIcon :name="m.icon" />{{ m.name }}</span
      ><strong>{{ m.value }}</strong>
    </div>
  </div>
  <section class="panel">
    <div class="panel-head">
      <div class="section-head">
        <h2>
          {{ dateLabel(dates[0], { day: 'numeric', month: 'short' }) }} –
          {{ dateLabel(dates[6], { day: 'numeric', month: 'short', year: 'numeric' }) }}
        </h2>
        <div class="cal-controls">
          <button type="button" class="icon-only" :aria-label="t.prevWeek" @click="move(-7)">
            <UiIcon name="prev" /></button
          ><UiButton @click="emit('day', new Date())">{{ t.today }}</UiButton
          ><button type="button" class="icon-only" :aria-label="t.nextWeek" @click="move(7)">
            <UiIcon name="next" />
          </button>
        </div>
      </div>
    </div>
    <div class="calendar-strip">
      <button
        v-for="d in dates"
        :key="dayKey(d)"
        type="button"
        class="day-btn"
        :class="{ active: dayKey(d) === dayKey(day), today: dayKey(d) === dayKey(new Date()) }"
        :aria-label="dateLabel(d, { dateStyle: 'full' })"
        :aria-pressed="dayKey(d) === dayKey(day)"
        @click="emit('day', d)"
      >
        <small>{{ t.weekday[d.getDay()] }}</small
        ><strong>{{ d.getDate() }}</strong
        ><span class="day-marker"><i v-if="group.has(dayKey(d))" class="day-dot" /></span>
      </button>
    </div>
    <div class="panel-head">
      <div class="between">
        <h3>{{ dateLabel(day, { weekday: 'long', day: 'numeric', month: 'long' }) }}</h3>
        <small>{{ active.length }} {{ t.itemTotal }}</small>
      </div>
    </div>
    <PostList
      v-if="active.length"
      :posts="active"
      :state="state"
      :empty="t.emptyDay"
      @open="(p) => emit('open', p)"
    /><UiEmpty v-else icon="calendar" :title="t.emptyDay" :desc="t.emptyDayHint"
      ><UiButton icon="plus" @click="emit('compose')">{{ t.newPost }}</UiButton></UiEmpty
    >
  </section>
  <small>{{ t.tz }} · {{ Intl.DateTimeFormat().resolvedOptions().timeZone }}</small>
</template>
