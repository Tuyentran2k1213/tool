<script setup lang="ts">
import { computed } from 'vue'
import { dailyThreads as d } from '../../i18n/dailyThreads'
import UiField from '../../shared/UiField.vue'
import type { ReelStyle, StyleCatalog } from './model'
const props = defineProps<{ settings: ReelStyle; catalog?: StyleCatalog; threads?: boolean }>()
const emit = defineEmits<{ change: [value: ReelStyle] }>()
const selected = (e: Event) => (e.target as HTMLSelectElement).value
const track = computed(() =>
  props.settings.music === 'mix' ? Object.keys(props.catalog?.tracks || {})[0] : props.settings.music,
)
</script>
<template>
  <details v-if="catalog" class="subform">
    <summary>{{ d.styling }}</summary>
    <div class="stack">
      <template v-if="threads"
        ><UiField :label="d.screen"
          ><select
            :value="settings.screenMode || 'cards'"
            @change="emit('change', { screenMode: selected($event) as ReelStyle['screenMode'] })"
          >
            <option v-for="key in ['prefer', 'required', 'cards'] as const" :key="key" :value="key">
              {{ d[key] }}
            </option>
          </select></UiField
        >
        <p class="hint">{{ d.screenHelp }}</p></template
      >
      <UiField :label="d.music"
        ><select :value="settings.music || 'off'" @change="emit('change', { music: selected($event) })">
          <option value="off">{{ d.off }}</option>
          <option value="mix">{{ d.mix }}</option>
          <option v-for="(name, id) in catalog.tracks" :key="id" :value="id">{{ name }}</option>
        </select></UiField
      >
      <audio
        v-if="track && catalog.tracks[track]"
        :key="track"
        controls
        preload="none"
        :aria-label="d.listen"
        :src="'/api/reel-music/' + track"
      ></audio>
      <label class="checkline"
        ><input
          type="checkbox"
          :checked="settings.memes"
          @change="emit('change', { memes: ($event.target as HTMLInputElement).checked })"
        />{{ d.memes }}</label
      >
      <UiField :label="d.pickEnding"
        ><select
          value=""
          @change="
            emit('change', { outro: selected($event) })
            ;($event.target as HTMLSelectElement).selectedIndex = 0
          "
        >
          <option value="" disabled>{{ d.pickEnding }}</option>
          <option v-for="line in catalog.endings" :key="line" :value="line">{{ line }}</option>
          <option value="">{{ d.noEnding }}</option>
        </select></UiField
      >
      <UiField :label="d.outro">
        <textarea
          rows="2"
          maxlength="240"
          :value="settings.outro || ''"
          @input="emit('change', { outro: selected($event) })"
        />
      </UiField>
    </div>
  </details>
</template>
