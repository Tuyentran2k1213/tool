<script setup lang="ts">
import { nextTick, ref, watch, onBeforeUnmount } from 'vue'
import { t } from '../i18n/vi'
import type { Session } from '../api'
import { contentPages, managementPages, roleKey, type Page } from './view'
import UiBrand from './UiBrand.vue'
import UiIcon from './UiIcon.vue'
const props = defineProps<{ page: Page; session: Session; open: boolean }>()
const emit = defineEmits<{
  page: [value: Page]
  menu: [value: boolean]
  logout: []
  workspace: [value: string]
  createWorkspace: []
}>()
const nav = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
function workspace(e: Event) {
  const input = e.target as HTMLSelectElement,
    value = input.value
  input.value = String(props.session.workspace?.id || '')
  emit('menu', false)
  if (value === '__new') emit('createWorkspace')
  else emit('workspace', value)
}
function key(e: KeyboardEvent) {
  if (!props.open) return
  if (e.key === 'Escape') {
    emit('menu', false)
    return
  }
  if (e.key === 'Tab') {
    const controls = Array.from(nav.value?.querySelectorAll<HTMLElement>('button,select') || [])
    if (e.shiftKey && document.activeElement === controls[0]) {
      e.preventDefault()
      controls.at(-1)?.focus()
    } else if (!e.shiftKey && document.activeElement === controls.at(-1)) {
      e.preventDefault()
      controls[0]?.focus()
    }
  }
}
watch(
  () => props.open,
  async (open) => {
    await nextTick()
    if (open) {
      nav.value?.querySelector<HTMLElement>('select')?.focus()
      window.addEventListener('keydown', key)
    } else {
      window.removeEventListener('keydown', key)
      trigger.value?.focus()
    }
  },
)
onBeforeUnmount(() => window.removeEventListener('keydown', key))
</script>
<template>
  <header class="mobile-bar">
    <UiBrand /><button
      ref="trigger"
      type="button"
      class="icon-only"
      :aria-expanded="open"
      aria-controls="navigation"
      :aria-label="t.menu"
      @click="emit('menu', !open)"
    >
      <UiIcon name="menu" />
    </button>
  </header>
  <button
    v-if="open"
    type="button"
    class="scrim"
    tabindex="-1"
    :aria-label="t.close"
    @click="emit('menu', false)"
  />
  <aside id="navigation" ref="nav" class="rail">
    <UiBrand />
    <div class="workspace-select">
      <label
        ><span class="rail-label">{{ t.workspace }}</span
        ><select :value="session.workspace?.id" :aria-label="t.selectWorkspace" @change="workspace">
          <option v-for="space in session.workspaces" :key="space.id" :value="space.id">
            {{ space.name }}
          </option>
          <option value="__new">＋ {{ t.createWorkspace }}</option>
        </select></label
      >
    </div>
    <nav
      v-for="group in [
        { label: t.content, pages: contentPages },
        { label: t.manage, pages: managementPages },
      ]"
      :key="group.label"
      class="rail-section"
      :aria-label="group.label"
    >
      <span class="rail-label">{{ group.label }}</span
      ><button
        v-for="p in group.pages"
        :key="p"
        type="button"
        class="nav-btn"
        :class="{ active: p === page }"
        :aria-current="p === page ? 'page' : undefined"
        @click="emit('page', p)"
      >
        <UiIcon :name="p" />{{ t[p] }}
      </button>
    </nav>
    <div class="rail-bottom">
      <div class="profile">
        <span class="avatar">{{ session.user?.name.trim().slice(0, 1).toLocaleUpperCase('vi') }}</span>
        <div class="profile-text">
          <strong>{{ session.user?.name }}</strong
          ><small>{{ t[roleKey(session.workspace?.role)] }}</small>
        </div>
        <button type="button" class="icon-only" :aria-label="t.logout" @click="emit('logout')">
          <UiIcon name="logout" />
        </button>
      </div>
    </div>
  </aside>
</template>
