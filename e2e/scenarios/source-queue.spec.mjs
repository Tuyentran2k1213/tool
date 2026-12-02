import { randomBytes } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { test, expect } from '../fixture.mjs'

test.use({
  publisherRows: [
    {
      externalId: 'arena',
      title: 'Giải đua cuối tuần',
      body: 'Vòng loại mở lúc 19 giờ thứ Bảy.',
      url: 'https://example.org/game/arena',
      score: 85,
    },
  ],
})
test('configuring a source recipe, reviewing styled versions and finding them in account queues', async ({
  studio,
  page,
}) => {
  const post = async (path, data) => {
    const res = await page.request.post(studio.origin + '/api/' + path, { data })
    expect(res.status(), await res.text()).toBe(200)
    return res.json()
  }
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const capture = async (locator, name) => {
    if (process.env.CAPTURE_QUEUE_GUIDE !== '1') return
    const dir = new URL('../../frontend/public/guide/', import.meta.url)
    await mkdir(dir, { recursive: true })
    await locator.screenshot({
      path: fileURLToPath(new URL(name + '.png', dir)),
      animations: 'disabled',
    })
  }
  await post('bootstrap', {
    secret: studio.secret,
    email: 'guide@example.test',
    name: 'Biên tập viên',
    password: randomBytes(18).toString('hex'),
  })
  const a = await post('accounts', {
    name: 'Bản tin Game',
    platform: 'x',
    style: 'Tin nhanh · {body}',
    secrets: { accessToken: 'example-only' },
  })
  const b = await post('accounts', {
    name: 'Cộng đồng Game',
    platform: 'facebook_group',
    style: '{body} Bạn sẽ tham gia chứ?',
  })
  const days = [0, 1, 2, 3, 4, 5, 6]
  for (const [accountId, time] of [
    [a.id, '09:00'],
    [b.id, '19:30'],
  ])
    await post('post-queue/settings', { accountId, revision: 0, days, times: [time] })
  const s = await post('automation/sources', {
    name: 'Tin từ ban tổ chức',
    type: 'publisher_json',
    locator: 'https://example.org/game-feed.json',
  })
  await post('automation/recipes', {
    sourceId: s.id,
    name: 'Bản tin cộng đồng',
    frequency: 'interval',
    intervalMinutes: 15,
    rank: 'hot',
    approval: 'review',
    targets: [
      { accountId: a.id, format: 'text', mode: 'api' },
      { accountId: b.id, format: 'text', mode: 'manual' },
    ],
  })
  await page.goto(studio.origin + '/#library')
  await page.getByText('Hàng chờ theo tài khoản', { exact: true }).click()
  await page.getByLabel('Chọn tài khoản đăng', { exact: true }).selectOption(b.id)
  const times = page.getByLabel('Giờ đăng (giờ Việt Nam)', { exact: true })
  await expect(times).toHaveValue('19:30')
  await capture(page.locator('form').filter({ has: times }), 'account-hours')
  await button(page, 'Tự động hóa').click()
  await button(page, 'Nguồn nội dung').click()
  await button(page, 'Cấu hình').click()
  const locatorField = dialog.getByLabel('URL feed HTTPS', { exact: true })
  await expect(locatorField).toHaveValue('https://example.org/game-feed.json')
  await capture(locatorField.locator('..'), 'source-address')
  await page.keyboard.press('Escape')
  await button(page, 'Quy trình').click()
  await button(page, 'Sửa').click()
  await dialog.getByText('Chủ đề và hashtag của đích này', { exact: true }).first().click()
  await dialog.getByLabel('Từ khóa chủ đề', { exact: false }).first().fill('giải đua')
  await dialog.getByLabel('Hashtag thêm vào bài đăng', { exact: false }).first().fill('#Racing')
  const languageAI = dialog.getByRole('switch', { name: 'Dùng AI ngôn ngữ cho quy trình' })
  await expect(languageAI).not.toBeChecked()
  await languageAI.check()
  await expect(dialog.getByRole('switch', { name: 'Dùng AI viết lại bài' })).toBeChecked()
  await languageAI.uncheck()
  await expect(dialog.getByRole('switch', { name: 'Dùng AI viết lại bài' })).toHaveCount(0)
  await dialog.getByLabel('Bật lịch tự động').check()
  await dialog.getByLabel('Cách chọn giờ đăng').selectOption('account_slots')
  await capture(dialog.getByRole('group', { name: 'Lịch và hạn mức', exact: true }), 'source-ranking')
  await capture(
    dialog.getByRole('group', { name: 'Biên tập và đăng', exact: true }),
    'publish-settings',
  )
  await button(dialog, 'Lưu').click()
  await expect(dialog).toBeHidden()
  await button(page, 'Chạy ngay').click()
  await button(dialog, 'Xác nhận chạy').click()
  await expect(dialog).toBeHidden()
  await studio.tick()
  await button(page, 'Làm mới').click()
  await button(page, 'Duyệt kết quả').click()
  const versions = dialog.getByLabel('Nội dung để đăng', { exact: true })
  await expect(versions.first()).toHaveValue('Tin nhanh · Vòng loại mở lúc 19 giờ thứ Bảy.\n\n#Racing')
  await expect(versions.last()).toHaveValue('Vòng loại mở lúc 19 giờ thứ Bảy. Bạn sẽ tham gia chứ?')
  await expect(dialog.locator('input[type=datetime-local]')).toHaveCount(0)
  await capture(
    dialog.getByRole('heading', { name: 'Nội dung theo kênh' }).locator('..'),
    'review-versions',
  )
  await button(dialog, 'Duyệt và đưa vào lịch').click()
  await button(dialog, 'Xác nhận duyệt').click()
  await expect(dialog).toBeHidden()
  await button(page, 'Kho bài viết').click()
  await page.getByText('Hàng chờ theo tài khoản', { exact: true }).click()
  for (const [name, time] of [
    [a.id, '09:00'],
    [b.id, '19:30'],
  ]) {
    await page.getByLabel('Chọn tài khoản đăng', { exact: true }).selectOption(name)
    const pending = page.locator('details li').filter({ hasText: 'Giải đua cuối tuần' })
    await expect(pending).toContainText(time)
  }
  await button(page, 'Tài khoản kênh').click()
  await button(page, 'Thêm tài khoản').click()
  await dialog.getByLabel('Nền tảng', { exact: true }).selectOption('facebook_group')
  await dialog.getByLabel('Tên hiển thị', { exact: true }).fill('Cộng đồng Game')
  await dialog
    .getByLabel('Liên kết kênh hoặc nhóm', { exact: true })
    .fill('https://www.facebook.com/groups/congdonggame')
  await capture(dialog, 'local-channel')
  await page.keyboard.press('Escape')
  await button(page, 'Máy kết nối').click()
  await button(page, 'Ghép nối máy').click()
  await dialog.getByLabel('Tên', { exact: true }).fill('Laptop biên tập')
  await dialog.getByLabel('Cộng đồng Game', { exact: true }).check()
  await dialog.getByLabel(/Mở Chrome profile đã chọn/).check()
  await capture(dialog, 'workstation-pair')
  await button(dialog, 'Ghép nối máy').click()
  await expect(dialog.locator('pre')).toContainText('--configure-browser')
  await page.keyboard.press('Escape')
  await button(page, 'Hướng dẫn bắt đầu').click()
  const illustrations = page.locator('.source-guide figure img')
  await expect(illustrations).toHaveCount(5)
  for (const img of await illustrations.all()) {
    const step = img.locator('xpath=ancestor::details[1]')
    if (!(await step.evaluate((el) => el.open))) await step.locator('summary').click()
    await img.scrollIntoViewIfNeeded()
    await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true)
    const before = page.context().pages().length
    const trigger = img.locator('..')
    await trigger.click()
    const preview = page.getByRole('dialog')
    await expect(preview).toBeVisible()
    await expect(preview.getByRole('img')).toHaveAttribute('src', await img.getAttribute('src'))
    await preview.getByRole('button', { name: 'Phóng to' }).click()
    await expect(preview.getByRole('button', { name: 'Thu vừa màn hình' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.keyboard.press('Escape')
    await expect(preview).toHaveCount(0)
    await expect(trigger).toBeFocused()
    expect(page.context().pages().length).toBe(before)
  }
})
