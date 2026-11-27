import { afterEach, describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PrimeVue from 'primevue/config'
import { h, defineComponent } from 'vue'
import { Field, Form } from 'vee-validate'
import { blank, type State } from '../../api'
import { t } from '../../i18n/vi'
import { buildTargets, editTarget, renderPreview } from './editor'
import ComposerForm from './ComposerForm.vue'
import UiField from '../../shared/UiField.vue'
const platform = {
  id: 'facebook_page',
  name: 'Facebook Page',
  formats: [
    { id: 'text', name: 'Bài chữ' },
    { id: 'reel', name: 'Reel' },
  ],
  automatic: ['text'],
  fields: [],
  guide: '',
  url: '',
}
const state: State = {
  ...blank,
  platforms: [platform],
  accounts: ['a1', 'a2'].map((id) => ({
    id,
    name: id,
    platform: platform.id,
    style: '',
    url: '',
    secretKeys: [],
    settings: {},
  })),
  styles: [{ id: 'style1', name: 'Mẫu', body: '{account}: {body}' }],
  configs: [{ platform: platform.id, style: 'style1', secretKeys: [] }],
}
afterEach(() => vi.unstubAllGlobals())
describe('multi-account composition', () => {
  it('builds one payload per selected destination and applies per-channel overrides', () => {
    const [a, b] = state.accounts
    const da = editTarget(state, a),
      db = editTarget(state, b)
    da.enabled = db.enabled = true
    da.mediaUrl = 'https://example.test/p.jpg'
    db.mode = 'api'
    expect(buildTargets(state, [da, db], 'local:shared')).toMatchObject([
      { accountId: 'a1', mode: 'manual', mediaUrl: da.mediaUrl },
      { accountId: 'a2', mode: 'api', mediaUrl: 'local:shared' },
    ])
    expect(renderPreview(state, a, 'Title', 'Xin chào', '')).toBe('a1: Xin chào')
    expect(renderPreview(state, b, 'Title', 'Xin chào', 'Bản riêng')).toBe('Bản riêng')
  })
  it('preserves an explicitly empty override when editing previously rendered default copy', () => {
    const d = editTarget(
      state,
      state.accounts[0],
      {
        id: 'j',
        accountId: 'a1',
        format: 'text',
        mode: 'manual',
        status: 'draft',
        body: 'a1: cũ',
        overrideBody: '',
      },
      'cũ',
    )
    expect(d.override).toBe('')
  })
  it('renders a form field label for the actual VeeValidate input element', () => {
    const wrapper = mount(
      defineComponent({
        render: () =>
          h(Form, null, {
            default: () => h(UiField, { label: t.name }, { default: () => h(Field, { name: 'name' }) }),
          }),
      }),
    )
    expect(wrapper.get('label').attributes('for')).toBeTruthy()
    expect(wrapper.get('input').attributes('id')).toBe(wrapper.get('label').attributes('for'))
    wrapper.unmount()
  })
  it('saves a real typed draft through the component when channels are not configured', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(ComposerForm, {
      props: { state: blank, admin: true, date: new Date() },
      global: { plugins: [PrimeVue, [VueQueryPlugin, { queryClient: new QueryClient() }]] },
    })
    await wrapper.get('input[maxlength="240"]').setValue('Ý tưởng')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
    await flushPromises()
    expect(
      JSON.parse(String((fetchMock.mock.calls as unknown as [string, RequestInit][])[0][1].body)),
    ).toMatchObject({ title: 'Ý tưởng', targets: [], scheduledAt: null })
    expect(wrapper.emitted('saved')).toBeTruthy()
    wrapper.unmount()
  })
  it('uses server-declared formats when showing API publishing controls', async () => {
    const wrapper = mount(ComposerForm, {
      props: { state, admin: true, date: new Date() },
      global: { plugins: [PrimeVue, [VueQueryPlugin, { queryClient: new QueryClient() }]] },
    })
    await wrapper.get('.subform input[type=checkbox]').setValue(true)
    const form = wrapper.get('.subform')
    const first = form.findAll('select')[0],
      second = form.findAll('select')[1]
    expect(second.text()).toContain(t.api)
    await first.setValue('reel')
    expect(second.text()).not.toContain(t.api)
    wrapper.unmount()
  })
})
