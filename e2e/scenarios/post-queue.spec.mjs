import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'

test('Xếp bản nháp cho từng kênh và giữ lịch sau khi khởi động lại', async ({ page, studio }) => {
  async function create(route, data) {
    const response = await page.request.post(studio.origin + '/api/' + route, { data })
    expect(response.ok(), await response.text()).toBe(true)
    return response.json()
  }
  await create('bootstrap', {
    secret: studio.secret,
    name: 'Chủ nhóm',
    email: 'queue@example.test',
    password: randomBytes(18).toString('hex'),
  })
  const account = await create('accounts', { name: 'Trang công nghệ', platform: 'facebook_page' })
  for (const title of ['Bản tin sáng', 'Ảnh hậu trường']) {
    await create('posts', {
      title,
      body: title,
      targets: [{ accountId: account.id, format: 'text', mode: 'manual' }],
    })
  }
  await page.goto(studio.origin + '/#library')
  await page.getByText('Hàng chờ theo tài khoản', { exact: true }).click()
  await page.getByLabel('Chọn tài khoản đăng', { exact: true }).selectOption(account.id)
  await page.getByRole('checkbox', { name: 'T3', exact: true }).check()
  await page.getByLabel('Giờ đăng (giờ Việt Nam)', { exact: true }).fill('08:15, 19:00')
  await page.getByRole('button', { name: 'Lưu khung giờ' }).click()
  await expect(page.getByText(/Giờ trống gần nhất/)).toBeVisible()
  await page.getByRole('checkbox', { name: 'Bản tin sáng' }).check()
  await page.getByRole('checkbox', { name: 'Ảnh hậu trường' }).check()
  await page.getByRole('button', { name: 'Xếp các bài đã chọn' }).click()
  const receipt = page.getByRole('status').filter({ hasText: 'Đã xếp lịch' }).getByRole('listitem')
  await expect(receipt).toHaveCount(2)
  await expect(receipt.first()).toContainText('Bản tin sáng')
  await expect(page.getByText('Chưa có bản nháp riêng cho tài khoản này.')).toBeVisible()
  await studio.restart()
  const prefs = await page.request.get(studio.origin + '/api/post-queue/' + account.id)
  expect((await prefs.json()).times).toEqual(['08:15', '19:00'])
  const state = await page.request.get(studio.origin + '/api/state')
  const { posts } = await state.json()
  expect(posts.every((p) => p.targets.length === 1 && p.targets[0].status === 'scheduled')).toBe(true)
})
