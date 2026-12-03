<script setup lang="ts">
import { computed } from 'vue'
import { backgroundsText as b } from '../../i18n/backgrounds'
import UiField from '../../shared/UiField.vue'
import UiButton from '../../shared/UiButton.vue'
import BackgroundShelf from './BackgroundShelf.vue'
import type { BackgroundPreset, ReelStyle } from './model'
const props = defineProps<{ settings: ReelStyle; items: BackgroundPreset[]; upload?: boolean }>()
const emit = defineEmits<{ change: [value: ReelStyle] }>()
const mode = computed(() => props.settings.backgroundMode || (props.upload ? 'upload' : 'shuffle'))
const playlist = computed(() => props.settings.backgroundPlaylist || [])
const labels = computed(() => new Map(props.items.map((v) => [v.id, v.label])))
function setList(ids: string[]) {
  emit('change', { backgroundPlaylist: ids.length ? ids : undefined })
}
function move(i: number, to: number) {
  const list = playlist.value.slice()
  ;[list[i], list[to]] = [list[to], list[i]]
  setList(list)
}
</script>
<template>
  <div class="stack">
    <UiField :label="b.method"
      ><select
        :value="mode"
        @change="
          emit('change', {
            backgroundMode: ($event.target as HTMLSelectElement).value as ReelStyle['backgroundMode'],
          })
        "
      >
        <option v-if="upload" value="upload">{{ b.upload }}</option>
        <option
          v-for="key in ['fixed', 'shuffle', 'sequence'] as const"
          :key="key"
          :value="key"
          :disabled="!items.length"
        >
          {{ b[key] }}
        </option>
      </select></UiField
    >
    <template v-if="mode !== 'upload'">
      <p v-if="mode !== 'fixed'" class="hint">
        {{ mode === 'shuffle' ? b.shuffleHelp : b.sequenceHelp }}
      </p>
      <BackgroundShelf
        :items="items"
        :group="settings.backgroundGroup"
        :selected="settings.backgroundPreset"
        @update:group="emit('change', { backgroundGroup: $event, backgroundPlaylist: undefined })"
        @update:selected="emit('change', { backgroundPreset: $event })"
        compact
      />
      <fieldset v-if="mode !== 'fixed' && items.length" class="subform stack">
        <legend>{{ b.playlist }}</legend>
        <small v-if="!playlist.length">{{ b.entireGroup }}</small>
        <ol v-else>
          <li v-for="(id, i) in playlist" :key="id">
            <span>{{ labels.get(id) || id }}</span>
            <div class="mini-actions">
              <template v-if="mode === 'sequence'"
                ><UiButton
                  :disabled="i === 0"
                  :aria-label="b.up + ' · ' + labels.get(id)"
                  @click="move(i, i - 1)"
                  >{{ b.up }}</UiButton
                >
                <UiButton
                  :disabled="i === playlist.length - 1"
                  :aria-label="b.down + ' · ' + labels.get(id)"
                  @click="move(i, i + 1)"
                  >{{ b.down }}</UiButton
                ></template
              ><UiButton
                :aria-label="b.remove + ' · ' + labels.get(id)"
                @click="setList(playlist.filter((v) => v !== id))"
                >{{ b.remove }}</UiButton
              >
            </div>
          </li>
        </ol>
        <div class="actions">
          <UiButton
            :disabled="!settings.backgroundPreset || playlist.includes(settings.backgroundPreset)"
            @click="settings.backgroundPreset && setList([...playlist, settings.backgroundPreset])"
            >{{ b.add }}</UiButton
          >
          <UiButton v-if="playlist.length" @click="setList([])">{{ b.reset }}</UiButton>
        </div>
      </fieldset>
      <p class="hint">{{ b.credit }}</p></template
    >
  </div>
</template>
