import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { blank, request, type Account, type State } from '../api'
import { t } from '../i18n/vi'
import ChannelForm from './ChannelForm.vue'
import PreferencesForm from './PreferencesForm.vue'
import IntakePanel from './IntakePanel.vue'
import AccessForm from './AccessForm.vue'
import { edits, roleLabel } from './model'
vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  request: vi.fn(),
}))
const query = vi.mocked(request),
  global = { plugins: [[PrimeVue, { unstyled: true }] as [typeof PrimeVue, { unstyled: boolean }]] }
const account: Account = {
  id: 'a1',
  name: 'Tin tức',
  platform: 'telegram',
  settings: { chatId: '-100' },
  secretKeys: ['botToken'],
  url: '',
  style: '',
}
function state(): State {
  return {
    ...blank,
    styles: [{ id: 'v1', name: 'Phổ thông', body: '{body}' }],
    accounts: [account],
    platforms: [
      {
        id: 'telegram',
        name: 'Telegram',
        formats: ['text'],
        automatic: ['text'],
        guide: '',
        url: '',
        fields: [
          { key: 'chatId', label: 'Chat ID', secret: false },
          { key: 'botToken', label: 'Bot token', secret: true },
        ],
      },
    ],
    configs: [{ platform: 'telegram', secretKeys: ['clientSecret'], style: 'v1' }],
  }
}
beforeEach(() => {
  query.mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
})
describe('settings and local intake', () => {
  it('preserves existing hidden tokens and pauses a single connected channel', async () => {
    query.mockResolvedValue({})
    const view = mount(ChannelForm, { props: { state: state(), account }, global })
    expect((view.get('input[name="botToken"]').element as HTMLInputElement).value).toBe('')
    await view.get('input[type=checkbox]').setValue(true)
    await view.get('input[name=chatId]').setValue('-900')
    await view.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(query).toHaveBeenCalledWith(
        'accounts',
        expect.objectContaining({
          id: 'a1',
          platform: 'telegram',
          settings: { paused: 'yes', chatId: '-900' },
          secrets: {},
        }),
      ),
    )
    expect(view.emitted('saved')).toHaveLength(1)
    view.unmount()
  })
  it('retains the workspace platform style and can explicitly remove a secret', async () => {
    query.mockResolvedValue({})
    const data = state()
    const view = mount(PreferencesForm, {
      props: { state: data, platform: data.platforms[0], mode: 'config' },
      global,
    })
    await view.get('input[type=checkbox]').setValue(true)
    await view.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(query).toHaveBeenCalledWith('configs', {
        platform: 'telegram',
        style: 'v1',
        secrets: { clientSecret: null },
      }),
    )
    view.unmount()
  })
  it('imports the actual pasted content, refreshes the workspace and displays receipt', async () => {
    query.mockImplementation(async (_path, body) =>
      (body as { action: string }).action === 'list' ? { sources: [] } : { count: 1, replayed: false },
    )
    const view = mount(IntakePanel, { global })
    await flushPromises()
    await view.get('textarea').setValue('Tiêu đề mới\nNội dung')
    await view.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(query).toHaveBeenCalledWith('intake', {
        action: 'import',
        format: 'text',
        content: 'Tiêu đề mới\nNội dung',
      }),
    )
    expect(view.emitted('refresh')).toHaveLength(1)
    expect(view.text()).toContain(t.savedCount)
    view.unmount()
  })
  it('issues a one-time command with an explicit account allowlist', async () => {
    query.mockResolvedValue({
      expiresAt: new Date().toISOString(),
      windows: 'powershell-connect',
      unix: 'sh-connect',
    })
    const view = mount(AccessForm, { props: { mode: 'device', state: state() }, global })
    await view.get('input[name=name]').setValue('Máy thiết kế')
    await view.get('input[value=a1]').setValue(true)
    await view.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(query).toHaveBeenCalledWith('devices/pair', {
        name: 'Máy thiết kế',
        accountIds: ['a1'],
        installOpenClaw: false,
      }),
    )
    expect(view.text()).toContain('powershell-connect')
    const unix = view.findAll('button').find((b) => b.text() === t.unix)
    await unix?.trigger('click')
    expect(view.text()).toContain('sh-connect')
    view.unmount()
  })
  it('keeps a selected Windows folder when generating the pairing command', async () => {
    query.mockResolvedValue({
      expiresAt: new Date().toISOString(),
      windows: 'windows-drive-command',
      unix: 'unix-command',
    })
    const view = mount(AccessForm, { props: { mode: 'device', state: state() }, global })
    await view.get('input[name=name]').setValue('Laptop')
    await view.get('input[name=installRoot]').setValue('D:/Công cụ')
    await view.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(query).toHaveBeenCalledWith(
        'devices/pair',
        expect.objectContaining({ installRoot: 'D:/Công cụ' }),
      ),
    )
    expect(view.text()).toContain('windows-drive-command')
    expect(view.text()).not.toContain('unix-command')
    view.unmount()
  })
  it('rejects credentials in public settings and duplicate dynamic keys', () => {
    const fields = {
      secret: false,
      names: new Set(['chatId']),
      changes: {},
      initial: {},
      removed: new Set<string>(),
      extras: [{ key: 'apiKey', value: 'broken', rowId: 0 }],
    }
    expect(() => edits(fields)).toThrow()
    expect(() => edits({ ...fields, extras: [{ key: 'chatId', value: 'new', rowId: 1 }] })).toThrow()
    expect(roleLabel('owner')).toBe(t.owner)
  })
})
