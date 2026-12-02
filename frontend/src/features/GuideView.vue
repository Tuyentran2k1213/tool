<script setup lang="ts">
import { computed, ref, nextTick } from 'vue'
import { deviceGuide as d } from '../i18n/deviceGuide'
import { getFormats } from './automation/model'
import { guide as g } from '../i18n/guide'
import { sourceQueueGuide as q } from '../i18n/sourceQueueGuide'
import { t } from '../i18n/vi'
import { automationText as m } from '../i18n/automation'
import UiButton from '../shared/UiButton.vue'
import GuidePhoto from '../shared/GuidePhoto.vue'
import type { Page } from '../shared/view'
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
const emit = defineEmits<{ go: [page: Page, tab?: 'sources' | 'recipes' | 'runs'] }>()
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
