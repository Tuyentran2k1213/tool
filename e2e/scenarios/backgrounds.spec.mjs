import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'
test.use({ presetPack: true })
test('a rotating background renders from the installed pack and keeps its source on approval', async ({
  studio,
  page,
}) => {
  const api = async (path, data) => {
    const url = studio.origin + '/api/' + path
    const res = data ? await page.request.post(url, { data }) : await page.request.get(url)
    expect(res.status(), await res.text()).toBe(200)
    return res.json()
  }
  expect((await page.request.get(studio.origin + '/api/backgrounds/park-a')).status()).toBe(401)
  await api('bootstrap', {
    name: 'Studio QA',
    secret: studio.secret,
    email: 'backgrounds@example.test',
    password: randomBytes(18).toString('hex'),
  })
  const account = await api('accounts', { platform: 'facebook_page', name: 'Page QA' })
  const source = await api('automation/sources', {
    type: 'threads_selection',
    name: 'Ví dụ',
    locator: 'https://www.threads.com/@sample/post/Demo',
    settings: { topic: 'Bài thử', comments: 'Một bình luận.' },
  })
  await page.goto(studio.origin + '/#automation')
  const btn = (scope, name) => scope.getByRole('button', { name, exact: true })
  await btn(page, 'Kho video nền').click()
  await expect(page).toHaveURL(studio.origin + '/#automation/backgrounds')
  await page.reload()
  await expect(page.getByLabel('Nhóm video nền')).toBeVisible()
  await expect
    .poll(() =>
      page
        .locator('img[src$="/poster"]')
        .first()
        .evaluate((img) => img.naturalWidth),
    )
    .toBe(90)
  await btn(page, 'Xem mẫu').click()
  await expect(page.locator('video')).toHaveAttribute('src', '/api/backgrounds/park-a')
  const bytes = await page.request.get(studio.origin + '/api/backgrounds/park-a', {
    headers: { Range: 'bytes=0-7' },
  })
  expect(bytes.status()).toBe(206)
  await btn(page, 'Quy trình').click()
  await btn(page, 'Tạo quy trình').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên', { exact: true }).fill('Reel thử')
  await dialog.getByLabel('Nguồn', { exact: true }).selectOption(source.id)
  await dialog.getByLabel('Dựng media', { exact: true }).check()
  await dialog.getByLabel('Mẫu dựng video').selectOption('thread_comments')
  await dialog.getByLabel('Giọng đọc', { exact: true }).selectOption('silent')
  await dialog.getByLabel('Cách chọn video nền').selectOption('shuffle')
  await dialog.getByLabel('Nhóm video nền').selectOption('parkour')
  await dialog.getByLabel('Kiểu hiển thị').selectOption('classic')
  await dialog.getByLabel('Tôi có quyền biên tập và phân phối media nguồn.').check()
  await btn(dialog, 'Thêm đích đăng').click()
  await dialog.getByLabel('Định dạng').selectOption('reel')
  await btn(dialog, 'Lưu').click()
  await expect(dialog).toBeHidden()
  const recipe = (await api('automation')).recipes[0]
  expect(recipe.media.backgroundGroup).toBe('parkour')
  expect(recipe.media.backgroundId).toBeUndefined()
  await api('automation/preview-conversation', { id: recipe.id })
  await studio.tick()
  const run = (await api('automation')).runs[0]
  expect(run.status, run.detail).toBe('review')
  expect(run.targets[0].backgroundLabel).toMatch(/^park-[ab]$/)
  expect(run.targets[0].body).toContain('https://example.org/source')
  await api('automation/review', {
    id: run.id,
    decision: 'approve',
    targets: [{ accountId: account.id, format: 'reel', body: 'Mô tả đã sửa.' }],
  })
  const saved = (await api('state')).posts[0]
  expect(saved.targets[0].body).toContain('Mô tả đã sửa.')
  expect(saved.targets[0].body).toContain('CC BY 4.0')
})
