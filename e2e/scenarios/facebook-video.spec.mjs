import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'
import { studioDestination } from '../../frontend/extension/link.mjs'

test('Facebook toolbar handoff opens the right workspace, confirms the recipe and queues one preview', async ({
  studio,
  page,
}) => {
  async function post(path, data) {
    const res = await page.request.post(studio.origin + '/api/' + path, { data })
    expect(res.status(), await res.text()).toBe(200)
    return res.json()
  }
  await post('bootstrap', {
    secret: studio.secret,
    email: 'video@example.test',
    name: 'Editor',
    password: randomBytes(18).toString('hex'),
  })
  const channel = await post('accounts', { name: 'GTA', platform: 'x' })
  const source = await post('automation/sources', {
    name: 'My Page',
    type: 'facebook_page',
    locator: '4567',
    secrets: { accessToken: 'fixture' },
  })
  const recipe = await post('automation/recipes', {
    name: 'Video GTA',
    sourceId: source.id,
    media: { enabled: true, rightsConfirmed: true },
    targets: [{ accountId: channel.id, format: 'video', mode: 'manual' }],
  })
  const fragment = new URL(
    studioDestination('https://www.facebook.com/my.page/videos/pcb.321/9988?fbclid=no'),
  ).hash
  await page.goto(studio.origin + '/' + fragment)
  const button = page.getByRole('button', { name: 'Lấy video để duyệt · Video GTA' })
  await expect(button).toBeVisible()
  let state = await (await page.request.get(studio.origin + '/api/automation')).json()
  expect(state.polls).toHaveLength(0)
  await button.click()
  await expect(page.getByRole('heading', { name: 'Video gửi từ Facebook' })).toBeHidden()
  state = await (await page.request.get(studio.origin + '/api/automation')).json()
  expect(state.polls).toHaveLength(1)
  expect(state.polls[0].recipeId).toBe(recipe.id)
  expect(state.runs).toHaveLength(0)
  const zip = await page.request.get(studio.origin + '/studio-facebook.zip')
  expect(zip.headers()['content-type']).toContain('application/zip')
  expect((await zip.body()).subarray(0, 2).toString()).toBe('PK')
})
