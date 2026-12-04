import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'
const replies = Array.from({ length: 12 }, (_, i) => ({
  id: String(i),
  text: 'Câu ' + i,
  likes: i + 1,
}))
const post = (code, likes, replies) => ({
  url: 'https://www.threads.com/@gta/post/' + code,
  text: code,
  likes,
  replies,
})
test.use({
  presetPack: true,
  dailyFeed: {
    items: [
      post('Top', 500, replies.slice(0, 9)),
      post('Next', 300, [
        ...replies,
        { id: 'other', text: ' CÂU 1 ', likes: 1 },
        { text: 'Thiếu số tim' },
      ]),
    ],
  },
})
async function setup(studio, page) {
  const api = async (p, data) => {
    const url = studio.origin + '/api/' + p
    const r = data ? await page.request.post(url, { data }) : await page.request.get(url)
    expect(r.status(), await r.text()).toBe(200)
    return r.json()
  }
  await api('bootstrap', {
    name: 'QA',
    email: 'daily@example.test',
    password: randomBytes(20).toString('hex'),
    secret: studio.secret,
  })
  const a = await api('accounts', { platform: 'facebook_page', name: 'Góc GTA' })
  const src = await api('automation/sources', {
    type: 'threads_feed',
    name: 'GTA Việt',
    locator: 'https://example.org/threads.json',
  })
  return { api, a, src }
}
test('two choices enable a daily Reel and reserve approval for the selected Page', async ({
  studio,
  page,
}) => {
  const { api, a, src } = await setup(studio, page)
  await page.goto(studio.origin + '/#automation/daily-threads')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nguồn Threads', { exact: true }).selectOption(src.id)
  await dialog.getByLabel('Facebook Page đích').selectOption(a.id)
  await dialog.getByText('Nền, giọng và lịch chạy', { exact: true }).click()
  await dialog.getByLabel('Cách chọn video nền').selectOption('sequence')
  await dialog.getByLabel('Mẫu video nền').selectOption('park-b')
  await dialog.getByRole('button', { name: 'Thêm mẫu đang xem' }).click()
  await dialog.getByLabel('Mẫu video nền').selectOption('park-a')
  await dialog.getByRole('button', { name: 'Thêm mẫu đang xem' }).click()
  await dialog.getByLabel('Giọng đọc', { exact: true }).selectOption('random')
  await dialog.getByLabel('Giọng đọc chủ đề và lời kết').selectOption('Thiện Minh')
  await dialog.getByLabel('Giọng dùng cho bình luận').selectOption('custom')
  await expect(dialog.getByRole('button', { name: 'Kích hoạt quy trình' })).toBeDisabled()
  await dialog.getByRole('checkbox', { name: 'Trúc Ly', exact: true }).check()
  await dialog.getByRole('checkbox', { name: 'Hải Đăng', exact: true }).check()
  await dialog.getByLabel('Giọng muốn nghe thử', { exact: true }).selectOption('Trúc Ly')
  const audio = await page.request.get(
    studio.origin + '/api/reel-voices/' + encodeURIComponent('Trúc Ly'),
  )
  expect(audio.status()).toBe(200)
  expect((await audio.body()).length).toBeGreaterThan(1000)
  await dialog.getByRole('button', { name: 'Kích hoạt quy trình' }).click()
  await expect(dialog).toBeHidden()
  const recipe = (await api('automation')).recipes[0]
  expect(recipe.enabled).toBe(true)
  expect(recipe.aiProvider).toBe('none')
  expect(recipe.media.aiOutro).toBe(false)
  expect(recipe.media.backgroundPlaylist).toEqual(['park-b', 'park-a'])
  expect(recipe.media.commentVoices).toEqual(['Trúc Ly', 'Hải Đăng'])
  expect(recipe.media.narratorVoice).toBe('Thiện Minh')
  expect((await api('automation/daily-threads', { sourceId: src.id, accountId: a.id })).id).toBe(
    recipe.id,
  )
  await studio.restart()
  studio.advanceTo(recipe.nextAt + 1000)
  await studio.tick()
  const state = await api('automation')
  expect(state.recipes).toHaveLength(1)
  expect(
    state.runs,
    JSON.stringify({ polls: state.polls, recipe: state.recipes[0].lastDetail }),
  ).toHaveLength(1)
  const run = state.runs[0]
  expect(run.status, run.detail).toBe('review')
  expect(run.targets[0].backgroundLabel).toBe('park-b')
  expect(run.title).toContain('Next')
  expect(run.targets[0].rankedCommentCount).toBe(12)
  expect((await api('state')).posts).toHaveLength(0)
  await page.getByRole('button', { name: 'Kết quả chạy', exact: true }).click()
  await page.getByRole('button', { name: 'Làm mới', exact: true }).click()
  await page.getByRole('button', { name: 'Duyệt kết quả', exact: true }).click()
  await expect(dialog.getByText('12 bình luận đã lọc theo lượt tim')).toBeVisible()
  await dialog.getByLabel('Sửa lời kết riêng cho video này').fill('Hẹn gặp lại ở chặng sau!')
  await expect(dialog.getByRole('button', { name: 'Duyệt và đưa vào lịch' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Dựng lại với lời kết này' }).click()
  await expect(dialog).toBeHidden()
  await studio.tick()
  const updated = (await api('automation')).runs[0]
  expect(updated.targets[0].reelStyle.outro).toBe('Hẹn gặp lại ở chặng sau!')
  expect(updated.mediaUrl).not.toBe(run.mediaUrl)
  const stale = await page.request.post(studio.origin + '/api/automation/review', {
    data: { id: run.id, decision: 'approve', expectedMediaUrl: run.mediaUrl },
  })
  expect(stale.status()).toBe(409)
  await page.getByRole('button', { name: 'Làm mới', exact: true }).click()
  await page.getByRole('button', { name: 'Duyệt kết quả', exact: true }).click()
  await expect(dialog.locator('input[type="datetime-local"]')).toHaveValue(/T19:00$/)
  await dialog.getByRole('button', { name: 'Duyệt và đưa vào lịch' }).click()
  await dialog.getByRole('button', { name: 'Xác nhận duyệt' }).click()
  await expect(dialog).toBeHidden()
  const [saved] = (await api('state')).posts
  expect(saved.targets[0].accountId).toBe(a.id)
  expect(new Date(saved.scheduledAt).getTime()).toBe(run.suggestedAt)
  studio.advanceTo(recipe.nextAt + 61000)
  await api('automation/run', { id: recipe.id })
  await studio.tick()
  expect((await api('automation')).runs).toHaveLength(1)
})

test('one-off builds a single draft, then exposes the existing workflow for editing', async ({
  studio,
  page,
}) => {
  const { api, a, src } = await setup(studio, page)
  const invalid = await page.request.post(studio.origin + '/api/automation/daily-threads', {
    data: {
      sourceId: src.id,
      accountId: a.id,
      style: { voiceMode: 'rotate', commentVoices: ['No such preset'] },
    },
  })
  expect(invalid.status()).toBe(400)
  await page.goto(studio.origin + '/#automation/daily-threads')
  const dialog = page.getByRole('dialog')
  const choose = async () => {
    await dialog.getByLabel('Nguồn Threads', { exact: true }).selectOption(src.id)
    await dialog.getByLabel('Facebook Page đích').selectOption(a.id)
  }
  await choose()
  await dialog.getByText('Nền, giọng và lịch chạy', { exact: true }).click()
  await dialog.getByLabel('Cách chạy quy trình').selectOption('once')
  await dialog.getByRole('button', { name: 'Chỉ dựng một Reel ngay' }).click()
  await expect(dialog).toBeHidden()
  const recipe = (await api('automation')).recipes[0]
  expect(recipe.enabled).toBe(false)
  await studio.restart()
  await studio.tick()
  expect((await api('automation')).runs[0].status).toBe('review')
  await studio.tick()
  studio.advanceTo(recipe.nextAt + 86400000)
  await studio.tick()
  expect((await api('automation')).polls).toHaveLength(1)
  expect((await api('state')).posts).toHaveLength(0)
  await page.goto(studio.origin + '/#automation/daily-threads')
  await page.reload()
  await choose()
  await dialog.getByRole('button', { name: 'Sửa quy trình đã có' }).click()
  await expect(dialog.getByLabel('Tên', { exact: true })).toHaveValue(recipe.name)
})

test('daily Reel opts into a paired Hermes worker and its spoken outro', async ({ studio, page }) => {
  const { api, a, src } = await setup(studio, page)
  const url = (route) => studio.origin + '/api/' + route
  const args = { sourceId: src.id, accountId: a.id, useAgent: true }
  const missing = await page.request.post(url('automation/daily-threads'), { data: args })
  expect(missing.status()).toBe(400)
  const pairResponse = await page.request.post(url('devices/pair'), {
    data: { name: 'Máy dựng Reel', accountIds: [] },
  })
  expect(pairResponse.status()).toBe(201)
  const pair = await pairResponse.json()
  const claim = await page.request.post(url('device-agent/claim'), { data: { code: pair.code } })
  expect(claim.status()).toBe(201)
  await api('automation/ai', {
    provider: 'agent',
    engine: 'hermes',
    model: 'hermes-agent',
    deviceId: pair.id,
    limit: 4,
  })
  await page.goto(studio.origin + '/#automation/daily-threads')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nguồn Threads', { exact: true }).selectOption(src.id)
  await dialog.getByLabel('Facebook Page đích').selectOption(a.id)
  const edit = dialog.getByRole('checkbox', { name: /Soạn tiêu đề và caption/ })
  await expect(edit).not.toBeChecked()
  await edit.check()
  await dialog.getByRole('checkbox', { name: 'Dùng AI viết lời kết cho từng Reel' }).check()
  await dialog.getByRole('button', { name: 'Kích hoạt quy trình' }).click()
  await expect(dialog).toBeHidden()
  const [recipe] = (await api('automation')).recipes
  expect(recipe).toMatchObject({
    aiProvider: 'agent',
    rewriteAI: true,
    approval: 'review',
    media: { aiOutro: true },
  })
  expect(recipe.dailyBudget).toBeGreaterThan(0)
})
