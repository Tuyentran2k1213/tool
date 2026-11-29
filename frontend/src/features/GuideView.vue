<script setup lang="ts">
import { computed } from 'vue'
import { getFormats } from './automation/model'
import { guide as g } from '../i18n/guide'
import { sourceQueueGuide as q } from '../i18n/sourceQueueGuide'
import { t } from '../i18n/vi'
import { automationText as m } from '../i18n/automation'
import UiButton from '../shared/UiButton.vue'
import type { Page } from '../shared/view'
import type { State } from '../api'
const props = defineProps<{ state: State; admin: boolean }>()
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
  <div class="stack guide">
    <section class="panel stack source-guide">
      <h2>{{ q.title }}</h2>
      <p>{{ q.intro }}</p>
      <details v-for="(step, i) in q.steps" :key="step.image" :open="i === 0">
        <summary>{{ i + 1 }} · {{ step.title }}</summary>
        <div class="stack">
          <p v-for="line in step.paragraphs" :key="line">{{ line }}</p>
          <figure>
            <a :href="'/guide/' + step.image + '.png'" target="_blank" rel="noopener"
              ><img :src="'/guide/' + step.image + '.png'" :alt="step.alt" loading="lazy"
            /></a>
            <figcaption>{{ step.caption }}</figcaption>
          </figure>
        </div>
      </details>
      <details>
        <summary>{{ q.help }}</summary>
        <ul>
          <li v-for="line in q.troubleshoot" :key="line">{{ line }}</li>
        </ul>
      </details>
      <div class="actions">
        <UiButton @click="emit('go', 'library')">{{ q.queueAction }}</UiButton
        ><UiButton @click="emit('go', 'automation', 'sources')">{{ q.sourceAction }}</UiButton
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
.source-guide figure {
  margin: 0;
}
.source-guide img {
  display: block;
  max-width: 100%;
  height: auto;
  border: 1px solid #d4dfd6;
  border-radius: 0.4rem;
}
.source-guide figcaption {
  margin-top: 0.4rem;
  font-size: 0.9rem;
}
</style>
