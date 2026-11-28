import { computed, onMounted, onBeforeUnmount, type Ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { blank, request, SESSION_CHANGED, type State, type Session } from '../api'
import { UI } from '../limits'
import type { Page } from '../shared/view'
export function useStudio(page: Ref<Page>) {
  const client = useQueryClient()
  const sessionQuery = useQuery({
    queryKey: ['session'],
    queryFn: () => request<Session>('session'),
    retry: false,
  })
  const session = computed(() => sessionQuery.data.value)
  const workspaceId = computed(() => session.value?.workspace?.id)
  const statePath = computed(() =>
    ['operations', 'automation', 'watch', 'planner'].includes(page.value)
      ? 'state?view=operations'
      : 'state',
  )
  const stateQuery = useQuery({
    queryKey: computed(
      () => ['workspace', workspaceId.value, session.value?.user?.id, statePath.value] as const,
    ),
    enabled: computed(() => !!workspaceId.value),
    queryFn: ({ queryKey, signal }) => request<State>(queryKey[3], undefined, undefined, signal),
    refetchInterval: UI.refreshDeviceMs,
    retry: false,
  })
  const state = computed(() => ({ ...blank, ...stateQuery.data.value }))
  async function refresh() {
    if (workspaceId.value)
      await client.invalidateQueries({ queryKey: ['workspace', workspaceId.value] })
  }
  async function refreshSession() {
    client.removeQueries({ queryKey: ['workspace'] })
    await client.invalidateQueries({ queryKey: ['session'] })
    await refresh()
  }
  const sync = () => {
    void client.invalidateQueries({ queryKey: ['session'] })
  }
  onMounted(() => window.addEventListener(SESSION_CHANGED, sync))
  onBeforeUnmount(() => window.removeEventListener(SESSION_CHANGED, sync))
  const sessionAction = useMutation({
    mutationFn: async (input: { path: string; data?: unknown }) =>
      request(input.path, input.data ?? {}),
    onSuccess: refreshSession,
  })
  return { session, state, refresh, refreshSession, sessionAction, sessionQuery, stateQuery }
}
