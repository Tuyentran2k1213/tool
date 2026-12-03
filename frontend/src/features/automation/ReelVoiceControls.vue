<script setup lang="ts">
import { computed, ref } from 'vue'
import { automationText as m } from '../../i18n/automation'
import { dailyThreads as d } from '../../i18n/dailyThreads'
import UiField from '../../shared/UiField.vue'
import type { AutomationState, ReelStyle } from './model'
const props = defineProps<{ settings: ReelStyle; caps: AutomationState['capabilities'] }>()
const emit = defineEmits<{ change: [value: ReelStyle] }>()
const mode = computed(() => props.settings.voiceMode || 'single')
const voices = computed(() => props.caps.voices || [])
const samples = computed(() => props.caps.voiceSamples || [])
const selected = computed(() => props.settings.commentVoices)
const sample = ref('')
const currentSample = computed(() =>
  samples.value.includes(sample.value)
    ? sample.value
    : samples.value.includes(props.settings.narratorVoice || d.defaultNarrator)
      ? props.settings.narratorVoice || d.defaultNarrator
      : samples.value[0],
)
const value = (e: Event) => (e.target as HTMLSelectElement).value
function toggle(name: string, event: Event) {
  const others = (selected.value || []).filter((v) => v !== name)
  emit('change', {
    commentVoices: (event.target as HTMLInputElement).checked ? [...others, name] : others,
  })
}
</script>
<template>
  <div class="stack">
    <UiField :label="m.voices"
      ><select
        :value="mode"
        @change="emit('change', { voiceMode: value($event) as ReelStyle['voiceMode'] })"
      >
        <option value="single">{{ m.single }}</option>
        <option value="rotate">{{ d.sequentialVoice }}</option>
        <option value="random">{{ d.randomVoice }}</option>
        <option value="silent">{{ m.silent }}</option>
      </select></UiField
    >
    <template v-if="mode !== 'silent'"
      ><p v-if="!voices.length" class="hint">{{ d.noVoiceBank }}</p>
      <template v-else>
        <UiField :label="d.narrator"
          ><select
            :value="settings.narratorVoice || d.defaultNarrator"
            @change="emit('change', { narratorVoice: value($event) })"
          >
            <option v-for="v in voices" :key="v" :value="v">{{ v }}</option>
          </select></UiField
        >
        <template v-if="mode !== 'single'">
          <UiField :label="d.voiceGroup"
            ><select
              :value="selected ? 'custom' : 'all'"
              @change="emit('change', { commentVoices: value($event) === 'custom' ? [] : undefined })"
            >
              <option value="all">{{ d.allVoices }}</option>
              <option value="custom">{{ d.pickVoices }}</option>
            </select></UiField
          >
          <fieldset v-if="selected" class="subform">
            <legend>{{ d.pickVoices }}</legend>
            <div class="voice-grid">
              <label v-for="v in voices" :key="v" class="checkline"
                ><input type="checkbox" :checked="selected.includes(v)" @change="toggle(v, $event)" />{{
                  v
                }}</label
              >
            </div>
            <p v-if="!selected.length" class="hint">{{ d.selectOne }}</p>
            <template v-else
              ><p class="hint">{{ d.selectedVoices }} · {{ selected.join(' → ') }}</p>
              <small v-if="mode === 'rotate'">{{ d.customOrder }}</small></template
            >
          </fieldset></template
        >
        <template v-if="currentSample"
          ><UiField :label="d.previewVoice"
            ><select :value="currentSample" @change="sample = value($event)">
              <option v-for="v in samples" :key="v" :value="v">{{ v }}</option>
            </select></UiField
          ><audio
            :key="currentSample"
            controls
            preload="none"
            :aria-label="d.previewVoice + ' · ' + currentSample"
            :src="'/api/reel-voices/' + encodeURIComponent(currentSample)"
        /></template> </template
    ></template>
  </div>
</template>
<style scoped>
.voice-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.4rem;
}
.voice-grid label {
  margin: 0;
}
audio {
  width: min(100%, 22rem);
  height: 2.5rem;
}
</style>
