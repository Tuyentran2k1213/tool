<script setup lang="ts">
import { ref, watch } from 'vue'
import { automationText as m } from '../../i18n/automation'
import { vd } from '../../i18n/videoDownload'
import { backgroundsText as b } from '../../i18n/backgrounds'
import BackgroundShelf from './BackgroundShelf.vue'
import UiField from '../../shared/UiField.vue'
import MediaUpload from './MediaUpload.vue'
import ReelStyleControls from './ReelStyleControls.vue'
import type { AutomationState, BackgroundPreset, MediaSettings } from './model'
const props = defineProps<{
  capabilities: AutomationState['capabilities']
  backgrounds?: BackgroundPreset[]
  languageAi?: boolean
  youtube?: boolean
  threads?: boolean
  studioStyle?: AutomationState['reelStudio']
}>()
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
watch(
  () => media.value.audioMode,
  (mode) => {
    if (mode !== 'original') media.value.captionMode = 'vietnamese'
  },
)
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
      <UiField :label="m.videoTemplate"
        ><select v-model="media.template">
          <option value="original">{{ m.originalTemplate }}</option>
          <option value="thread_comments">{{ m.threadTemplate }}</option>
        </select></UiField
      >
      <template v-if="media.template === 'thread_comments'">
        <p class="hint">{{ m.threadHelp }}</p>
        <ReelStyleControls
          :settings="media"
          :catalog="studioStyle"
          :threads="threads"
          @change="Object.assign(media, $event)"
        />
        <p v-if="media.voiceMode !== 'silent'" class="notice">{{ m.speechRequired }}</p>
        <div class="grid2">
          <UiField :label="m.cardLayout"
            ><select v-model="media.layout">
              <option v-for="key in ['white', 'framed', 'classic'] as const" :key="key" :value="key">
                {{ m[key] }}
              </option>
            </select></UiField
          >
          <UiField :label="m.voices"
            ><select v-model="media.voiceMode">
              <option value="silent">{{ m.silent }}</option>
              <option value="rotate">{{ m.rotate }}</option>
              <option value="single">{{ m.single }}</option>
            </select></UiField
          >
        </div>
        <MediaUpload
          v-if="media.layout === 'framed'"
          v-model="media.stickerId"
          :label="m.sticker"
          accept="image/png,image/jpeg,image/webp"
          @busy="(v) => busy('sticker', v)"
        />
        <UiField :label="b.method">
          <select
            :value="media.backgroundMode || 'upload'"
            @change="
              media.backgroundMode = ($event.target as HTMLSelectElement)
                .value as MediaSettings['backgroundMode']
            "
          >
            <option value="upload">{{ b.upload }}</option>
            <option value="fixed" :disabled="!backgrounds?.length">{{ b.fixed }}</option>
            <option value="shuffle" :disabled="!backgrounds?.length">{{ b.shuffle }}</option>
          </select>
        </UiField>
        <template v-if="media.backgroundMode && media.backgroundMode !== 'upload'">
          <p v-if="media.backgroundMode === 'shuffle'" class="hint">{{ b.shuffleHelp }}</p>
          <BackgroundShelf
            :items="backgrounds || []"
            v-model:group="media.backgroundGroup"
            v-model:selected="media.backgroundPreset"
            compact
          />
          <p class="hint">{{ b.credit }}</p>
        </template>
        <MediaUpload
          v-else
          v-model="media.backgroundId"
          :label="m.background"
          accept="video/*"
          @busy="(v) => busy('background', v)"
        />
        <div class="grid2">
          <UiField :label="m.commentCount"
            ><select v-model.number="media.commentCount">
              <option v-for="count in [10, 20]" :key="count" :value="count">{{ count }}</option>
            </select></UiField
          >
          <UiField :label="m.commentOrder"
            ><select v-model="media.commentOrder">
              <option value="source">{{ m.sourceOrder }}</option>
              <option value="reactions">{{ m.reactOrder }}</option>
            </select></UiField
          >
        </div>
      </template>
      <template v-else>
        <p class="hint">{{ m.engineHelp }}</p>
        <UiField v-if="youtube" :label="vd.quality" :hint="vd.rules"
          ><select v-model.number="media.youtubeHeight">
            <option v-for="h in [360, 480, 720, 1080]" :key="h" :value="h">
              {{ vd.resolution(h) }}
            </option>
          </select></UiField
        >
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
        <div v-if="media.burnSubtitles || media.audioMode !== 'original'" class="stack">
          <UiField :label="m.captionMode"
            ><select v-model="media.captionMode">
              <option value="vietnamese">{{ m.captionVi }}</option>
              <option v-if="media.audioMode === 'original'" value="original">
                {{ m.captionOriginal }}
              </option>
            </select></UiField
          >
          <p v-if="media.captionMode !== 'original'" class="notice">
            {{ languageAi ? m.translationOn : m.translationOff }}
          </p>
          <label class="checkline"
            ><input type="checkbox" v-model="media.captionsOnly" role="switch" />{{
              m.captionsOnly
            }}</label
          >
          <p v-if="!media.captionsOnly" class="hint">{{ m.asrRequired }}</p>
          <UiField :label="m.suppliedSrt" :hint="m.suppliedHint">
            <textarea v-model="media.vietnameseSrt" rows="4" maxlength="40000" />
          </UiField>
        </div>
        <p v-if="media.audioMode !== 'original'" class="notice">{{ m.speechRequired }}</p>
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
          v-if="media.originalId || media.vietnameseSrt || (media.audioMode === 'stem' && media.stemId)"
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
        <div v-if="media.cleanup" class="hint">{{ m.roiDefinition }}</div></template
      >
      <label class="checkline"
        ><input v-model="media.rightsConfirmed" required type="checkbox" />{{ m.rights }}</label
      ></template
    >
  </fieldset>
</template>
