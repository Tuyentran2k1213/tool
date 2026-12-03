import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'

test('YouTube desktop command stays local and strips unrelated link parameters', async ({
  studio,
  page,
}) => {
  const response = await page.request.post(studio.origin + '/api/bootstrap', {
    data: {
      secret: studio.secret,
      email: 'video@example.test',
      name: 'Media',
      password: randomBytes(16).toString('hex'),
    },
  })
  expect(response.ok()).toBeTruthy()
  await page.goto(studio.origin + '/#automation')
  await page.getByRole('button', { name: 'Tải video', exact: true }).click()
  await page
    .getByLabel('Liên kết video', { exact: false })
    .fill('https://youtube.com/shorts/YE7VzlLtp-4?private=ignored')
  await page.getByLabel('Nơi tải').selectOption({ label: 'Máy cá nhân · lưu MP4 trên máy' })
  await page.getByLabel('Tôi có quyền tải và sử dụng video này.').check()
  await page.getByLabel('Chọn tệp cookie YouTube của tôi trên máy cá nhân').check()
  await expect(page.locator('pre').last()).toHaveText(
    'python studio-youtube.py --id=YE7VzlLtp-4 --height 720 --choose-cookies',
  )
  const script = await page.request.get(studio.origin + '/downloads/studio-youtube.py')
  expect(script.ok()).toBeTruthy()
  expect(await script.text()).toContain('youtube_cookies(')
  expect(
    await (await page.request.get(studio.origin + '/api/automation/video-imports')).json(),
  ).toEqual([])

  await page.route('**/api/automation/video-imports', (route) =>
    route.fulfill({
      json: [
        {
          id: 'example',
          kind: 'youtube',
          title: 'Demo',
          status: 'failed',
          detail: 'YouTube yêu cầu xác minh.',
          mediaId: null,
        },
      ],
    }),
  )
  await page.reload()
  await page.getByRole('button', { name: 'Tải video', exact: true }).click()
  await page.getByRole('button', { name: 'Dùng link MP4 gốc của chủ video' }).click()
  await expect(page.getByLabel('Nguồn tải')).toHaveValue('mp4')
  await expect(page.getByLabel('Liên kết video', { exact: false })).toBeFocused()
  await expect(page.getByLabel('Tôi có quyền tải và sử dụng video này.')).not.toBeChecked()
})
