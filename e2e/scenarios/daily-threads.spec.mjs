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
test('two choices enable a daily Reel and reserve approval for the selected Page', async ({
  studio,
  page,
}) => {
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
  await page.goto(studio.origin + '/#automation/daily-threads')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nguồn Threads', { exact: true }).selectOption(src.id)
  await dialog.getByLabel('Facebook Page đích').selectOption(a.id)
  await dialog.getByRole('button', { name: 'Kích hoạt quy trình' }).click()
  await expect(dialog).toBeHidden()
  const recipe = (await api('automation')).recipes[0]
  expect(recipe.enabled).toBe(true)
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
