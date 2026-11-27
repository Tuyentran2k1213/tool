import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PrimeVue from 'primevue/config'
import { ApiError, blank, request, type Session } from '../../api'
import { opsText as m } from '../../i18n/operations'
import { canVerify, supportsAction, type Operation } from './model'
import JobActionForm from './JobActionForm.vue'
import OperationsView from './OperationsView.vue'
vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  request: vi.fn(),
}))
const api = vi.mocked(request)
const globals = () => ({
  plugins: [
    [PrimeVue, { unstyled: true }],
    [VueQueryPlugin, { queryClient: new QueryClient() }],
  ] as [
    [typeof PrimeVue, { unstyled: boolean }],
    [typeof VueQueryPlugin, { queryClient: QueryClient }],
  ],
})
const session: Session = {
  user: { id: 'jane', role: 'owner', name: 'Jane' },
  workspace: { id: 'north', name: 'N', role: 'owner' },
  workspaces: [],
  bootstrap: false,
}
const fixture: Operation = {
  id: 'job1',
  revision: 13,
  accountId: 'acc',
  platform: 'telegram',
  format: 'text',
  mode: 'api',
  title: 'Bài thử',
  status: 'needs_review',
  detail: '',
  remoteId: '',
  attempts: 2,
  scheduledAt: 1,
  nextAt: 1,
  updatedAt: 1,
  committed: true,
}
const fields = {
  id: 'job1',
  revision: 13,
  title: 'A',
  accountName: 'Kênh A',
  action: 'reconcile' as const,
}
beforeEach(() => api.mockReset())
afterEach(() => vi.restoreAllMocks())
describe('publishing operations', () => {
  it('requires verification and a meaningful note, and guards decisions by role and status', () => {
    const base = {
      verified: true,
      decision: 'not_published' as const,
      admin: true,
      note: '  Kiểm tra trên nền tảng  ',
    }
    expect(canVerify(base)).toBe(true)
    for (const x of [{ admin: false }, { verified: false }, { note: '   ' }])
      expect(canVerify({ ...base, ...x })).toBe(false)
    expect(supportsAction(fixture, 'retry')).toBe(false)
    expect(supportsAction({ ...fixture, status: 'failed' }, 'retry')).toBe(false)
    expect(supportsAction({ ...fixture, status: 'failed', committed: false }, 'retry')).toBe(true)
  })
  it('a negative decision never triggers retry, includes the observed revision and clears a previously entered remote id', async () => {
    api.mockResolvedValue({ ok: true })
    const view = mount(JobActionForm, { props: { ...fields, admin: true }, global: globals() })
    await view.get('select').setValue('published')
    await view.get('input:not([type=checkbox])').setValue('old-post')
    await view.get('select').setValue('not_published')
    await view.get('textarea').setValue('  Đã kiểm tra đúng tài khoản.  ')
    expect(view.get('button[type=submit]').attributes('disabled')).toBeDefined()
    await view.get('input[type=checkbox]').setValue(true)
    await view.get('form').trigger('submit')
    await flushPromises()
    expect(api).toHaveBeenCalledExactlyOnceWith('targets/reconcile', {
      id: 'job1',
      expectedRevision: 13,
      decision: 'not_published',
      note: 'Đã kiểm tra đúng tài khoản.',
    })
    expect(view.emitted('saved')).toBeTruthy()
    view.unmount()
  })
  it('editors can record verified publication; a conflict requests refresh with no replay', async () => {
    api.mockRejectedValue(new ApiError(409, 'out of date'))
    const view = mount(JobActionForm, { props: { ...fields, admin: false }, global: globals() })
    expect(view.find('option[value=not_published]').exists()).toBe(false)
    await view.get('select').setValue('published')
    await view.get('textarea').setValue('Đã kiểm tra bài trên nền tảng.')
    await view.get('input[type=checkbox]').setValue(true)
    await view.get('form').trigger('submit')
    await flushPromises()
    expect(view.emitted('conflict')).toBeTruthy()
    expect(api).toHaveBeenCalledTimes(1)
    view.unmount()
  })
  it('fetches history on expansion, encodes cursor and resets pagination when filtered', async () => {
    api.mockImplementation(async (path: string) =>
      path.endsWith('/history')
        ? {
            events: [{ status: 'needs_review', kind: 'transition', detail: 'Dấu vết thật', at: 1000 }],
            truncated: false,
          }
        : ({ items: [fixture], nextCursor: path.includes('cursor') ? null : 'p/+1' } as never),
    )
    const view = mount(OperationsView, { props: { session, state: { ...blank } }, global: globals() })
    await flushPromises()
    expect(api).toHaveBeenCalledExactlyOnceWith('operations')
    const click = async (label: string) => {
      await view
        .findAll('button')
        .find((b) => b.text() === label)!
        .trigger('click')
      await flushPromises()
    }
    await click(m.details)
    expect(api).toHaveBeenCalledWith('operations/job1/history')
    expect(view.text()).toContain('Dấu vết thật')
    await click(m.next)
    expect(api).toHaveBeenCalledWith('operations?cursor=p%2F%2B1')
    await view.get('select').setValue('failed')
    await flushPromises()
    expect(api).toHaveBeenLastCalledWith('operations?status=failed')
    view.unmount()
  })
})
