<script setup lang="ts">
import { computed, ref } from 'vue'
import { t } from '../../i18n/vi'
import { equal, type Id, type State, type Post } from '../../api'
import PostList from './PostList.vue'
import AccountQueue from './AccountQueue.vue'
import { queueText as q } from '../../i18n/postQueue'
import UiField from '../../shared/UiField.vue'

const props = defineProps<{ state: State; onlyReplies?: boolean; workspace?: Id; admin?: boolean }>()
defineEmits<{ open: [p: Post]; refresh: [] }>()
const queueAccount = ref<Id>('')
const search = ref(''),
  status = ref(''),
  account = ref('')
const posts = computed(() =>
  props.state.posts.filter(
    (p) =>
      (!props.onlyReplies || p.targets.some((j) => /comment|reply/.test(j.format))) &&
      (!status.value ||
        p.targets.some((j) => j.status === status.value) ||
        (!p.scheduledAt && status.value === 'draft')) &&
      (!account.value || p.targets.some((j) => equal(j.accountId, account.value))) &&
      (p.title + ' ' + p.body).toLocaleLowerCase('vi').includes(search.value.toLocaleLowerCase('vi')),
  ),
)
</script>
<template>
  <details v-if="workspace && !onlyReplies" class="panel">
    <summary>{{ q.title }}</summary>
    <div class="stack">
      <UiField :label="q.pick" :hint="q.intro"
        ><select v-model="queueAccount">
          <option value="">{{ q.pick }}</option>
          <option v-for="a in state.accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select></UiField
      >
      <AccountQueue
        v-if="queueAccount"
        :key="queueAccount"
        :workspace="workspace"
        :account="queueAccount"
        :posts="state.posts"
        :admin="!!admin"
        @refresh="$emit('refresh')"
      />
    </div>
  </details>
  <div class="filters">
    <input type="search" v-model="search" :aria-label="t.search" :placeholder="t.search" /><select
      v-model="status"
      :aria-label="t.posts"
    >
      <option value="">{{ t.all }} · {{ t.posts }}</option>
      <option v-for="(l, k) in t.status" :key="k" :value="k">{{ l }}</option></select
    ><select v-model="account" :aria-label="t.account">
      <option value="">{{ t.all }} · {{ t.account }}</option>
      <option v-for="a in state.accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
    </select>
  </div>
  <section class="panel">
    <PostList
      :posts="posts"
      :state="state"
      :empty="onlyReplies ? t.inboxEmpty : state.posts.length ? t.noMatches : t.emptyPosts"
      :desc="onlyReplies ? t.inboxHint : t.noPostsHint"
      @open="(p) => $emit('open', p)"
    />
  </section>
</template>
