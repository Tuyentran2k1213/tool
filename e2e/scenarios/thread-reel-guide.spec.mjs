import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'

test('the Threads to Page guide includes playable example assets, a background and a shortcut to sources', async ({
  studio,
  page,
}) => {
  const response = await page.request.post(studio.origin + '/api/bootstrap', {
    data: {
      secret: studio.secret,
      email: 'guide@example.test',
      name: 'Hướng dẫn',
      password: randomBytes(20).toString('hex'),
    },
  })
  expect(response.ok()).toBe(true)
  await page.goto(studio.origin + '/#guide')
  const guide = page.getByRole('region', { name: 'Dựng Reel từ một bài Threads cho Facebook Page' })
  await expect(guide.locator('ol > li')).toHaveCount(6)
  await guide.getByText('Xem và nghe Reel ví dụ', { exact: true }).click()
  const background = await page.request.get(
    await guide.getByRole('link', { name: /Tải video nền mẫu/ }).evaluate((link) => link.href),
  )
  expect(background.headers()['content-type']).toContain('video/mp4')
  expect((await background.body()).toString('ascii', 4, 8)).toBe('ftyp')
  const track = await page.request.get(await guide.locator('track').evaluate((el) => el.src))
  expect(track.headers()['content-type']).toContain('text/vtt')
  expect(await track.text()).toContain('Mình lấy xe, bật radio')
  const clip = guide.locator('video')
  const sample = await guide
    .getByRole('link', { name: 'Tải Reel ví dụ (MP4)' })
    .evaluate((el) => el.href)
  const range = await page.request.get(sample, { headers: { Range: 'bytes=0-7' } })
  expect(range.status()).toBe(206)
  expect((await range.body()).toString('ascii', 4)).toBe('ftyp')
  if (await clip.evaluate((el) => el.canPlayType('video/mp4; codecs="avc1.64001f, mp4a.40.2"'))) {
    await clip.evaluate((el) => el.load())
    await expect.poll(() => clip.evaluate((el) => [el.videoWidth, el.videoHeight])).toEqual([720, 1280])
  }
  const picture = guide.getByRole('button', { name: /Hai ô nhập chủ đề/ })
  await picture.click()
  const preview = page.getByRole('dialog')
  await expect(preview.getByRole('img')).toHaveAttribute('src', '/guide/threads-comments-input.png')
  await page.keyboard.press('Escape')
  await expect(picture).toBeFocused()
  await guide.getByRole('button', { name: 'Chọn bài Threads' }).click()
  await expect(page.getByRole('button', { name: 'Thêm nguồn', exact: true })).toBeVisible()
})
