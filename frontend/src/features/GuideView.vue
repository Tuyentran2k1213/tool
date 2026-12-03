<script setup lang="ts">
import { computed, ref, nextTick } from 'vue'
import { deviceGuide as d } from '../i18n/deviceGuide'
import { getFormats } from './automation/model'
import { guide as g } from '../i18n/guide'
import { threadReelGuide as reel } from '../i18n/threadReelGuide'
import { dailyThreads as daily } from '../i18n/dailyThreads'

import { sourceQueueGuide as q } from '../i18n/sourceQueueGuide'
import { t } from '../i18n/vi'
import { automationText as m } from '../i18n/automation'
import UiButton from '../shared/UiButton.vue'
import GuidePhoto from '../shared/GuidePhoto.vue'
import type { GuideTab, Page } from '../shared/view'
import type { State } from '../api'
const props = defineProps<{ state: State; admin: boolean }>()
const selected = ref<{ image: string; alt: string; caption: string } | null>(null)
const preview = ref<HTMLDialogElement>()
const enlarged = ref(false)
let opener: HTMLElement | null = null

async function showImage(step: NonNullable<typeof selected.value>, event: MouseEvent) {
  opener = event.currentTarget as HTMLElement
  selected.value = step
  enlarged.value = false
  await nextTick()
  preview.value?.showModal()
}
function closeImage() {
  selected.value = null
  opener?.focus()
}
const destinations = computed(() =>
  props.state.platforms.flatMap((p) => {
    const formats = getFormats(props.state, p.id).filter((f) =>
      ['video', 'shorts', 'reel'].includes(f.id),
    )
    if (!formats.length) return []
    return [
      {
        id: p.id,
        name: p.name,
        manual: formats.map((f) => f.name).join(', '),
        api: formats
          .filter((f) => p.automatic.includes(f.id))
          .map((f) => f.name)
          .join(', '),
      },
    ]
  }),
)
const emit = defineEmits<{ go: [page: Page, tab?: GuideTab] }>()
</script>
<template>
  <header class="page-head">
    <div>
      <h1>{{ t.guide }}</h1>
      <p>{{ g.intro }}</p>
    </div>
  </header>
  <dialog
    v-if="selected"
    ref="preview"
    class="image-preview"
    :aria-label="selected.caption"
    @close="closeImage"
    @click.self="preview?.close()"
  >
    <div class="stack">
      <div class="between wrap">
        <strong>{{ selected.caption }}</strong>
        <div class="actions">
          <button type="button" class="btn" @click="enlarged = !enlarged" :aria-pressed="enlarged">
            {{ enlarged ? d.fit : d.zoom }}
          </button>
          <button type="button" class="btn" autofocus @click="preview?.close()">{{ t.close }}</button>
        </div>
      </div>
      <div class="image-scroll" tabindex="0">
        <img :class="{ enlarged }" :src="'/guide/' + selected.image + '.png'" :alt="selected.alt" />
      </div>
    </div>
  </dialog>
  <div class="stack guide">
    <section class="panel stack reel-guide" aria-labelledby="thread-reel-heading">
      <h2 id="thread-reel-heading">{{ reel.title }}</h2>
      <p>{{ reel.intro }}</p>
      <details>
        <summary>{{ reel.sample }}</summary>
        <p>{{ reel.sampleHint }}</p>
        <video
          controls
          playsinline
          preload="none"
          poster="/guide/threads-reel-poster.png"
          :aria-label="reel.sample"
        >
          <source src="/guide/threads-reel-demo.mp4" type="video/mp4" />
          <track kind="captions" srclang="vi" label="Tiếng Việt" src="/guide/threads-reel-demo.vtt" />
        </video>
        <a href="/guide/threads-reel-demo.mp4" download>{{ reel.saveSample }}</a>
      </details>
      <ol class="stack">
        <li v-for="step in reel.steps" :key="step.title">
          <strong>{{ step.title }}</strong>
          <p>{{ step.body }}</p>
          <p v-if="'extra' in step">{{ step.extra }}</p>
          <p v-if="'background' in step">{{ reel.libraryHelp }}</p>
          <a v-if="'background' in step" href="/guide/threads-background.mp4" download>{{
            reel.saveBackground
          }}</a>
          <details v-if="'example' in step" open>
            <summary>{{ reel.example }}</summary>
            <p>{{ reel.topic }}</p>
            <pre>{{ reel.comments }}</pre>
            <p>{{ reel.note }}</p>
            <GuidePhoto :picture="reel.photo" @preview="showImage" />
          </details>
        </li>
      </ol>
      <details>
        <summary>{{ reel.next }}</summary>
        <p>{{ reel.repeat }}</p>
        <p>{{ reel.api }}</p>
      </details>
      <p v-if="!admin" class="notice">{{ reel.roles }}</p>
      <div class="actions">
        <UiButton @click="emit('go', 'accounts')">{{ reel.accounts }}</UiButton>
        <UiButton @click="emit('go', 'automation', 'sources')">{{ reel.sources }}</UiButton>
        <UiButton @click="emit('go', 'automation', 'recipes')">{{ reel.recipes }}</UiButton>
        <UiButton v-if="admin" @click="emit('go', 'automation', 'daily')">{{ daily.open }}</UiButton>
        <UiButton @click="emit('go', 'automation', 'backgrounds')">{{ m.backgrounds }}</UiButton>
        <UiButton @click="emit('go', 'automation', 'runs')">{{ reel.runs }}</UiButton>
      </div>
    </section>
    <section class="panel stack">
      <h2>{{ d.title }}</h2>
      <p>{{ d.intro }}</p>
      <details v-for="step in d.steps" :key="step.title">
        <summary>{{ step.title }}</summary>
        <ol>
          <li v-for="line in step.lines" :key="line">{{ line }}</li>
        </ol>
        <GuidePhoto v-if="step.picture" :picture="step.picture" @preview="showImage" />
        <a
          v-for="link in step.links"
          :key="link.url"
          class="btn"
          :href="link.url"
          target="_blank"
          rel="noopener noreferrer"
          >{{ link.label }}</a
        >
      </details>
      <div class="actions">
        <UiButton @click="emit('go', 'accounts')">{{ d.accounts }}</UiButton><UiButton
          @click="emit('go', 'devices')"
          >{{ d.devices }}</UiButton
        >
      </div>
    </section>
    <section class="panel stack source-guide">
      <h2>{{ q.title }}</h2>
      <p>{{ q.intro }}</p>
      <details>
        <summary>{{ m.openAiGuide }}</summary>
        <ol>
          <li v-for="step in m.aiGuideSteps" :key="step">{{ step }}</li>
        </ol>
      </details>
      <details>
        <summary>{{ q.facebookTitle }}</summary>
        <ol>
          <li v-for="step in q.facebookSteps" :key="step">{{ step }}</li>
        </ol>
        <a class="btn" href="/studio-facebook.zip" download>{{ q.extension }}</a>
      </details>
      <details>
        <summary>{{ q.topicTitle }}</summary>
        <ul>
          <li v-for="example in q.topicExamples" :key="example">{{ example }}</li>
        </ul>
      </details>
      <details v-for="(step, i) in q.steps" :key="step.image" :open="i === 0">
        <summary>{{ i + 1 }} · {{ step.title }}</summary>
        <div class="stack">
          <p v-for="line in step.paragraphs" :key="line">{{ line }}</p>
          <GuidePhoto :picture="step" @preview="showImage" />
        </div>
      </details>
      <details>
        <summary>{{ q.help }}</summary>
        <ul>
          <li v-for="line in q.troubleshoot" :key="line">{{ line }}</li>
        </ul>
      </details>
      <div class="actions">
        <UiButton @click="emit('go', 'library')">{{ q.queueAction }}</UiButton><UiButton
          @click="emit('go', 'automation', 'sources')"
          >{{ q.sourceAction }}</UiButton
        ><UiButton @click="emit('go', 'automation', 'recipes')">{{ q.recipeAction }}</UiButton>
      </div>
    </section>
    <section class="panel stack">
      <h2>{{ g.accountsTitle }}</h2>
      <p>{{ g.accounts }}</p>
      <p>{{ g.count }} · {{ state.accounts.length }}</p>
      <p>{{ g.login }}</p>
      <div class="actions">
        <UiButton @click="emit('go', 'accounts')">{{ t.accounts }}</UiButton><a
          class="btn"
          href="https://www.facebook.com/login/"
          target="_blank"
          rel="noopener noreferrer"
          >{{ t.facebookLogin }}</a
        >
      </div>
    </section>
    <section class="panel stack">
      <h2>{{ g.sourcesTitle }}</h2>
      <p>{{ g.manual }}</p>
      <code>{{ g.example }}</code>
      <p>{{ g.pinned }}</p>
      <p>{{ g.automatic }}</p>
      <UiButton @click="emit('go', 'automation', 'sources')">{{ m.sources }}</UiButton>
    </section>
    <section class="panel stack">
      <h2>{{ g.renderTitle }}</h2>
      <p>{{ g.render }}</p>
      <p>{{ g.voice }}</p>
      <p>{{ g.targets }}</p>
      <details>
        <summary>{{ g.capability }}</summary>
        <ul>
          <li v-for="p in destinations" :key="p.id">
            <strong>{{ p.name }}</strong> · {{ g.manualFormats }} ({{ p.manual }})<template
              v-if="p.api"
            >
              · {{ g.autoFormats }} ({{ p.api }})</template
            >
          </li>
        </ul>
      </details>
      <UiButton @click="emit('go', 'automation', 'recipes')">{{ m.newRecipe }}</UiButton>
    </section>
    <section class="panel stack">
      <h2>{{ g.reviewTitle }}</h2>
      <p>{{ g.review }}</p>
      <p>{{ g.handoff }}</p>
      <div class="actions">
        <UiButton @click="emit('go', 'automation', 'runs')">{{ m.runs }}</UiButton><UiButton
          @click="emit('go', 'planner')"
          >{{ t.planner }}</UiButton
        ><UiButton @click="emit('go', 'library')">{{ t.library }}</UiButton>
      </div>
    </section>
    <p v-if="!admin" class="notice">{{ g.role }}</p>
  </div>
</template>
<style scoped>
.guide {
  max-width: 54rem;
}
.guide h2 {
  font-size: 1.2rem;
}
.guide p {
  margin: 0;
  line-height: 1.65;
}
.guide .panel > .btn {
  justify-self: start;
  align-self: start;
}
.reel-guide video {
  display: block;
  width: min(100%, 18rem);
  aspect-ratio: 9 / 16;
  margin-block: 0.6rem;
  background: #141a17;
}
.reel-guide pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.reel-guide summary,
.source-guide summary {
  cursor: pointer;
  font-weight: 600;
  padding: 0.55rem 0;
}

.image-preview {
  width: min(76rem, 95vw);
  max-width: 95vw;
  max-height: 94dvh;
  border: 0;
  border-radius: 12px;
  padding: 1rem;
  color: var(--ink);
}
.image-preview::backdrop {
  background: rgb(12 23 20 / 0.76);
}
.image-scroll {
  overflow: auto;
  max-height: 74dvh;
  text-align: center;
}
.image-scroll img {
  display: block;
  max-width: 100%;
  max-height: 72dvh;
  width: auto;
  height: auto;
  margin: auto;
}
.image-scroll img.enlarged {
  max-width: none;
  max-height: none;
  width: max(140%, 900px);
}
.guide details li {
  margin-bottom: 0.5rem;
  line-height: 1.55;
}
</style>
