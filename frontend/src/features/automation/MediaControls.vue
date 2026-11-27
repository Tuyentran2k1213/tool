<script setup lang="ts">
import { ref } from 'vue'
import { automationText as m } from '../../i18n/automation'
import UiField from '../../shared/UiField.vue'
import MediaUpload from './MediaUpload.vue'
import type { AutomationState, MediaSettings } from './model'
const props = defineProps<{ capabilities: AutomationState['capabilities'] }>()
const emit = defineEmits<{ uploading: [value: boolean] }>()
const media = defineModel<MediaSettings>({ required: true })
const uploads = ref(new Set<string>())
function busy(which: string, v: boolean) {
  const next = new Set(uploads.value)
  if (v) next.add(which)
  else next.delete(which)
  uploads.value = next
  emit('uploading', next.size > 0)
}
function region(mode: string) {
  media.value.cleanup =
    mode === 'keep'
      ? undefined
      : {
          mode: mode as 'crop' | 'delogo',
          x: mode === 'delogo' ? 1 : 0,
          y: mode === 'delogo' ? 1 : 0,
          w: 100,
          h: 100,
        }
}
</script>
<template>
  <fieldset class="subform stack">
    <legend>{{ m.media }}</legend>
    <label class="checkline"><input type="checkbox" v-model="media.enabled" />{{ m.render }}</label
    ><template v-if="media.enabled">
      <div class="mini-actions">
        <span
          v-for="(label, key) in { ffmpeg: m.ffmpeg, asr: m.asr, tts: m.tts }"
          :key="key"
          class="pill"
          :class="props.capabilities[key] ? 'good' : 'warn'"
          >{{ label }} · {{ props.capabilities[key] ? m.ready : m.notAvailable }}</span
        >
      </div>
      <p class="hint">{{ m.engineHelp }}</p>
      <MediaUpload
        v-model="media.originalId"
        :label="m.originalId"
        accept="video/*,image/*"
        @busy="(v) => busy('original', v)"
      />
      <UiField :label="m.language" :hint="m.languageHelp"
        ><select v-model="media.language">
          <option value="auto">{{ m.autoLang }}</option>
          <option value="en">{{ m.en }}</option>
          <option value="zh">{{ m.zh }}</option>
          <option value="vi">{{ m.vi }}</option>
        </select></UiField
      >
      <label class="checkline"
        ><input type="checkbox" v-model="media.burnSubtitles" />{{ m.burn }}</label
      >
      <UiField :label="m.audioMode"
        ><select v-model="media.audioMode">
          <option
            v-for="mode in ['original', 'duck', 'replace', 'stem'] as const"
            :key="mode"
            :value="mode"
          >
            {{ m[mode] }}
          </option>
        </select></UiField
      >
      <template v-if="media.audioMode !== 'original'"
        ><UiField :label="m.voice"
          ><select v-model="media.voice">
            <option value="hai_dang">{{ m.voiceLabel }}</option>
          </select></UiField
        ></template
      >
      <MediaUpload
        v-if="media.audioMode === 'stem'"
        v-model="media.stemId"
        :label="m.stemId"
        accept="audio/*"
        @busy="(v) => busy('stem', v)"
      />
      <UiField
        v-if="media.originalId || (media.audioMode === 'stem' && media.stemId)"
        :label="m.originalFor"
        :hint="m.originalForHint"
        ><input v-model.trim="media.originalFor" required
      /></UiField>
      <UiField :label="m.cleanup"
        ><select
          :value="media.cleanup?.mode || 'keep'"
          @change="region(($event.target as HTMLSelectElement).value)"
        >
          <option value="keep">{{ m.keep }}</option>
          <option value="delogo">{{ m.delogo }}</option>
          <option value="crop">{{ m.crop }}</option>
        </select></UiField
      >
      <template v-if="media.cleanup"
        ><small>{{ m.roiHelp }}</small>
        <div class="grid2">
          <UiField v-for="key in ['x', 'y', 'w', 'h'] as const" :key="key" :label="m[key]"
            ><input
              v-model.number="media.cleanup[key]"
              type="number"
              :min="key === 'w' || key === 'h' ? 1 : 0"
              required
          /></UiField></div
      ></template>
      <div v-if="media.cleanup" class="hint">{{ m.roiDefinition }}</div>
      <label class="checkline"
        ><input v-model="media.rightsConfirmed" required type="checkbox" />{{ m.rights }}</label
      ></template
    >
  </fieldset>
</template>
