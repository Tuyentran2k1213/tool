<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation } from '@tanstack/vue-query'
import { request, type User, type Id } from '../../api'
import { p } from '../../i18n/planner'
import { t } from '../../i18n/vi'
import UiField from '../../shared/UiField.vue'
import UiButton from '../../shared/UiButton.vue'
import type { PlanState, Rule } from './model'
const props = defineProps<{ data: PlanState; rule?: Rule; members: User[]; userId: Id }>()
const emit = defineEmits<{ saved: [] }>()
const choices = computed(() =>
  props.data.recipes.filter(
    (r) => props.rule?.recipeId === r.id || !props.data.rules.some((p) => p.recipeId === r.id),
  ),
)
const form = ref({
  ...{
    recipeId: choices.value[0]?.id || '',
    topic: '',
    reviewerId: String(props.userId),
    maxHours: 48,
    active: true,
    rev: 0,
  },
  ...props.rule,
  keywords: props.rule?.keywords.join(', ') || '',
  times: props.rule?.times.join(', ') || '09:00, 18:30',
})
const preset = ref('')
function applyPreset() {
  const samples = {
    game: {
      topic: p.game,
      keywords: 'GTA 6, GTA VI, Grand Theft Auto VI',
      times: '12:00, 19:30',
      maxHours: 72,
    },
    gold: {
      topic: p.gold,
      keywords: 'giá vàng, gold price, gold prices, SJC',
      times: '09:00, 16:30',
      maxHours: 4,
    },
    world: { topic: p.world, keywords: '', times: '08:00, 18:30', maxHours: 24 },
  }
  const sample = samples[preset.value as keyof typeof samples]
  if (sample) Object.assign(form.value, sample)
}
const list = (s: string) =>
  s
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
const save = useMutation({
  mutationFn: () =>
    request('automation/plan-rule', {
      ...form.value,
      keywords: list(form.value.keywords),
      times: list(form.value.times),
    }),
  onSuccess: () => emit('saved'),
})
</script>
<template>
  <form class="stack" @submit.prevent="save.mutate()">
    <UiField v-if="!rule" :label="p.presets"
      ><select v-model="preset" @change="applyPreset">
        <option value="">{{ p.custom }}</option>
        <option v-for="k in ['game', 'gold', 'world'] as const" :key="k" :value="k">{{ p[k] }}</option>
      </select></UiField
    ><UiField :label="p.recipe" :hint="p.allRules"
      ><select required v-model="form.recipeId" :disabled="!!rule">
        <option v-for="r in choices" :key="r.id" :value="r.id">{{ r.name }}</option>
      </select></UiField
    >
    <UiField :label="p.topic" :hint="p.topicHint"
      ><input v-model.trim="form.topic" required maxlength="100"
    /></UiField>
    <UiField :label="p.keywords" :hint="p.wordsHint"><input v-model="form.keywords" /></UiField>
    <div class="grid2">
      <UiField :label="p.times" :hint="p.timesHint"><input v-model="form.times" required /></UiField
      ><UiField :label="p.age" :hint="p.ageHint"
        ><input v-model.number="form.maxHours" type="number" min="1" max="168" required
      /></UiField>
    </div>
    <UiField :label="p.reviewer"
      ><select v-model="form.reviewerId" required>
        <option v-for="member in members" :key="member.id" :value="String(member.id)">
          {{ member.name }}
        </option>
      </select></UiField
    >
    <label class="checkline"><input v-model="form.active" type="checkbox" />{{ p.active }}</label>
    <p v-if="save.error.value" role="alert" class="form-error">{{ save.error.value.message }}</p>
    <div>
      <UiButton type="submit" primary :disabled="save.isPending.value">{{ t.save }}</UiButton>
    </div>
  </form>
</template>
