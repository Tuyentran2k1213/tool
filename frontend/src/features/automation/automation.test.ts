import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PrimeVue from 'primevue/config'
import { blank, request, type State, type Session } from '../../api'
import RecipeForm from './RecipeForm.vue'
import ProviderForm from './ProviderForm.vue'
import RunReview from './RunReview.vue'
import AutomationView from './AutomationView.vue'
import { emptyAutomation, newRecipe, type AutomationState } from './model'
import { automationText as m } from '../../i18n/automation'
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
const state: State = {
  ...blank,
  accounts: [
    { id: 'a', name: 'A', platform: 'fb', settings: {}, secretKeys: [], style: '', url: '' },
    { id: 'b', name: 'B', platform: 'fb', settings: {}, secretKeys: [], style: '', url: '' },
  ],
  platforms: [
    {
      id: 'fb',
      name: 'Facebook',
      formats: ['text', 'reply'],
      automatic: ['text'],
      fields: [],
      guide: '',
      url: '',
    },
  ],
}
const source = {
  id: 's',
  name: 'Nguồn thử',
  type: 'news',
  locator: 'https://example.test/news',
  settings: {},
  secretKeys: [],
}
const provider = { id: 'openai', name: 'OpenAI', local: false, needsKey: true }
const config = { provider: 'openai', model: 'example', hasKey: true, limit: 9, usedToday: 1 }
const data: AutomationState = {
  ...emptyAutomation,
  sources: [source],
  sourceTypes: [{ id: 'news', label: 'Feed', ranking: ['latest', 'hot'] }],
  aiProviders: [provider],
  aiConfigs: [config],
}
const session: Session = {
  bootstrap: false,
  user: { id: 'a', name: 'A', role: 'editor' },
  workspaces: [],
  workspace: { id: 'w', name: 'W', role: 'editor' },
}
beforeEach(() => {
  api.mockReset()
  api.mockResolvedValue({ ok: true })
})
afterEach(() => vi.restoreAllMocks())
describe('source automation', () => {
  it('retains stored provider credentials unless the user explicitly chooses removal', async () => {
    const setup = () => mount(ProviderForm, { props: { provider, config }, global: globals() })
    const view = setup()
    expect((view.get('input[type=password]').element as HTMLInputElement).value).toBe('')
    await view.get('form').trigger('submit')
    await vi.waitFor(() => expect(api).toHaveBeenCalled())
    expect(api.mock.calls[0][1]).not.toHaveProperty('secret')
    view.unmount()
    api.mockClear()
    const clear = setup()
    await clear.get('input[type=checkbox]').setValue(true)
    await clear.get('form').trigger('submit')
    await vi.waitFor(() => expect(api).toHaveBeenCalled())
    expect(api.mock.calls[0][1]).toMatchObject({ secret: null })
    clear.unmount()
  })
  it('preserves independent target instructions and only offers formats permitted for creating posts', async () => {
    const recipe = {
      ...newRecipe(source.id),
      id: 'r',
      name: 'Luồng QA',
      aiProvider: 'openai',
      targets: [
        { accountId: 'a', format: 'text', mode: 'manual' as const, instruction: 'Giọng tin tức' },
        { accountId: 'b', format: 'text', mode: 'api' as const, instruction: 'Giọng thân thiện' },
      ],
    }
    const view = mount(RecipeForm, { props: { model: data, state, recipe }, global: globals() })
    expect(view.find('option[value=reply]').exists()).toBe(false)
    const inputs = view.findAll('textarea')
    await inputs[1].setValue('Giọng vui vẻ')
    await view.get('form').trigger('submit')
    await vi.waitFor(() => expect(api).toHaveBeenCalled())
    expect(api.mock.calls[0]).toMatchObject([
      'automation/recipes',
      {
        approval: 'review',
        enabled: false,
        targets: [
          { accountId: 'a', mode: 'manual', instruction: 'Giọng tin tức' },
          { accountId: 'b', mode: 'api', instruction: 'Giọng vui vẻ' },
        ],
      },
    ])
    view.unmount()
  })
  it('displays edited review text for each destination and submits only on explicit final approval', async () => {
    const run = {
      id: 'run',
      recipeId: 'r',
      title: 'Điểm tin',
      createdAt: 1700000000000,
      status: 'review',
      targets: [{ accountId: 'a', format: 'text', body: 'Nguồn ban đầu' }],
    }
    const view = mount(RunReview, { props: { state, admin: false, run }, global: globals() })
    await view.get('textarea').setValue('Bản người dùng đã sửa')
    await view
      .findAll('button')
      .find((b) => b.text() === m.approveLabel)!
      .trigger('click')
    await flushPromises()
    expect(api).not.toHaveBeenCalled()
    await view.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(api).toHaveBeenCalledExactlyOnceWith('automation/review', {
        id: 'run',
        decision: 'approve',
        title: 'Điểm tin',
        targets: [{ accountId: 'a', format: 'text', body: 'Bản người dùng đã sửa' }],
      }),
    )
    view.unmount()
  })
  it('keeps editors out of credential and recipe mutations', async () => {
    api.mockResolvedValue(data)
    const view = mount(AutomationView, { props: { state, session }, global: globals() })
    await flushPromises()
    expect(view.findAll('button').some((b) => b.text() === m.newRecipe)).toBe(false)
    await view
      .findAll('button')
      .find((b) => b.text() === m.providers)!
      .trigger('click')
    await flushPromises()
    expect(view.findAll('button').some((b) => b.text() === m.configure)).toBe(false)
    view.unmount()
  })
})
