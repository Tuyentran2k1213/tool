<script setup lang="ts">
import { computed, ref } from 'vue'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import { t } from '../../i18n/vi'
import { request, type Session } from '../../api'
import UiField from '../../shared/UiField.vue'
import UiButton from '../../shared/UiButton.vue'
import UiBrand from '../../shared/UiBrand.vue'
const props = defineProps<{ session: Session; invite: string }>(),
  emit = defineEmits<{ done: [] }>()
const register = ref(!!props.invite),
  create = computed(() => !props.session.bootstrap && register.value && !!props.invite),
  first = computed(() => props.session.bootstrap)
const title = computed(() => (first.value ? t.first : create.value ? t.register : t.login))
const shape = computed(() =>
  toTypedSchema(
    z.object({
      name: first.value || create.value ? z.string().trim().min(1, t.required) : z.string().optional(),
      email: create.value ? z.string().optional() : z.string().email(t.required),
      password: z.string().min(first.value || create.value ? 12 : 1, t.required),
      workspaceName: first.value ? z.string().min(1, t.required) : z.string().optional(),
      secret: first.value ? z.string().min(1, t.required) : z.string().optional(),
    }),
  ),
)
const { defineField, handleSubmit, isSubmitting, errors } = useForm({
  validationSchema: shape,
  initialValues: { name: '', email: '', password: '', workspaceName: '', secret: '' },
})
const [name] = defineField('name'),
  [email] = defineField('email'),
  [password] = defineField('password'),
  [workspaceName] = defineField('workspaceName'),
  [secret] = defineField('secret')
const error = ref('')
const submit = handleSubmit(async (data) => {
  error.value = ''
  try {
    if (first.value) await request('bootstrap', data)
    else if (create.value) {
      await request('register', { token: props.invite, name: data.name, password: data.password })
      history.replaceState(null, '', location.pathname + location.search)
    } else await request('login', { email: data.email, password: data.password })
    emit('done')
  } catch (e) {
    error.value = e instanceof Error ? e.message : t.serverError
  }
})
</script>
<template>
  <main id="main" class="auth">
    <section class="auth-brand">
      <UiBrand />
      <div class="auth-art" aria-hidden="true" />
      <h1>{{ t.ready }}</h1>
    </section>
    <section class="auth-form">
      <h2>{{ title }}</h2>
      <p class="muted">{{ first ? t.firstHelp : create ? t.registerHelp : t.loginHelp }}</p>
      <form class="stack" @submit="submit">
        <fieldset class="form-fields stack" :disabled="isSubmitting">
          <UiField v-if="first || create" :label="t.name"
            ><input v-model="name" autocomplete="name" required maxlength="100" /></UiField
          ><UiField v-if="first" :label="t.workspaceName"
            ><input v-model="workspaceName" required maxlength="100" /></UiField
          ><UiField v-if="!create" :label="t.email"
            ><input v-model="email" type="email" autocomplete="email" required /></UiField
          ><UiField :label="first || create ? t.newPassword : t.password"
            ><input
              v-model="password"
              type="password"
              :autocomplete="first || create ? 'new-password' : 'current-password'"
              :minlength="first || create ? 12 : 1"
              required /></UiField
          ><UiField v-if="first" :label="t.bootstrapSecret"
            ><input v-model="secret" type="password" autocomplete="off" required
          /></UiField>
        </fieldset>
        <p v-if="error || Object.keys(errors).length" role="alert" class="form-error">
          {{ error || Object.values(errors)[0] }}
        </p>
        <UiButton type="submit" primary :disabled="isSubmitting">{{
          isSubmitting ? t.loading : title
        }}</UiButton>
      </form>
      <div v-if="invite && !first" class="section-spacer">
        <UiButton @click="register = !register">{{ register ? t.existing : t.newInvited }}</UiButton>
      </div>
    </section>
  </main>
</template>
