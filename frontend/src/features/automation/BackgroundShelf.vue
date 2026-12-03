<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { backgroundsText as b } from '../../i18n/backgrounds'
import UiField from '../../shared/UiField.vue'
import UiButton from '../../shared/UiButton.vue'
import type { BackgroundPreset } from './model'
const props = defineProps<{ items: BackgroundPreset[]; compact?: boolean }>()
const group = defineModel<string>('group', { default: 'all' })
const selected = defineModel<string>('selected', { default: '' })
const groups = computed(() => [...new Set(props.items.map((row) => row.group))])
const matches = computed(() =>
  props.items.filter((row) => group.value === 'all' || group.value === row.group),
)
const active = computed(() => matches.value.find((row) => row.id === selected.value))
const pageSize = 8
const limit = ref(pageSize)
const playing = ref(false)
watch(
  matches,
  (rows) => {
    limit.value = pageSize
    if (!rows.some((row) => row.id === selected.value)) selected.value = rows[0]?.id || ''
  },
  { immediate: true },
)
watch(selected, () => {
  playing.value = false
})
const path = (id: string) => '/api/backgrounds/' + encodeURIComponent(id)
function select(id: string) {
  selected.value = id
  playing.value = false
}
</script>
<template>
  <div class="stack">
    <p v-if="!items.length" class="hint">{{ b.empty }}</p>
    <template v-else>
      <div class="grid2">
        <UiField :label="b.group"
          ><select v-model="group">
            <option value="all">{{ b.all }} ({{ items.length }})</option>
            <option v-for="name in groups" :key="name" :value="name">
              {{ b.names[name] || name }}
            </option>
          </select></UiField
        >
        <UiField :label="b.preset"
          ><select v-model="selected">
            <option v-for="row in matches" :value="row.id" :key="row.id">{{ row.label }}</option>
          </select></UiField
        >
      </div>
      <small>{{ b.count(matches.length) }}</small>
      <div v-if="!compact" class="presets">
        <button
          v-for="row in matches.slice(0, limit)"
          :key="row.id"
          type="button"
          :aria-pressed="row.id === selected"
          @click="select(row.id)"
        >
          <img :src="path(row.id) + '/poster'" loading="lazy" alt="" width="144" height="212" />
          <span>{{ row.label }}</span>
        </button>
      </div>
      <UiButton v-if="!compact && matches.length > limit" @click="limit += pageSize">{{
        b.more
      }}</UiButton>
      <div v-if="active" class="sample stack">
        <strong>{{ active.label }}</strong>
        <div class="actions">
          <UiButton v-if="!playing" @click="playing = true">{{ b.preview }}</UiButton>
          <span>{{ b.byline(active.duration, active.author) }}</span>
        </div>
        <video
          v-if="playing"
          :key="active.id"
          controls
          playsinline
          preload="metadata"
          :src="path(active.id)"
          :aria-label="active.label"
        />
        <div class="actions">
          <a :href="active.source" target="_blank" rel="noreferrer">{{ b.source }}</a>
          <a :href="active.licenseUrl" target="_blank" rel="noreferrer">{{ active.license }}</a>
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.presets {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
  gap: 0.65rem;
}
.presets button {
  font: inherit;
  color: inherit;
  text-align: start;
  background: var(--surface, white);
  border: 1px solid #cfd8d3;
  border-radius: 0.5rem;
  overflow: hidden;
  padding: 0;
  cursor: pointer;
}
.presets button[aria-pressed='true'] {
  outline: 3px solid var(--forest);
  outline-offset: 1px;
}
.presets img {
  width: 100%;
  height: 9rem;
  object-fit: cover;
  display: block;
}
.presets span {
  display: block;
  padding: 0.5rem;
  font-size: 0.85rem;
}
.sample video {
  width: min(100%, 15rem);
  aspect-ratio: 9/16;
  border-radius: 0.5rem;
  background: #131916;
}
</style>
