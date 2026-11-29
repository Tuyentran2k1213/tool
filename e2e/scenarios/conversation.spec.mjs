import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runProgram } from '../../media-worker/runtime.mjs'
import { test, expect } from '../fixture.mjs'

test('preview in the browser holds an auto recipe and plays a locally voiced video when models are prepared', async ({
  page,
  studio,
}) => {
  const api = async (route, data, headers) => {
    const result = await page.request.post(studio.origin + '/api/' + route, { data, headers })
    expect(result.status(), await result.text()).toBe(200)
    return result.json()
  }
  await api('bootstrap', {
    secret: studio.secret,
    name: 'QA',
    email: 'demo@example.test',
    password: randomBytes(24).toString('hex'),
  })
  const { id: accountId } = await api('accounts', { name: 'YouTube QA', platform: 'youtube' })
  const { id: sourceId } = await api('automation/sources', {
    type: 'conversation_import',
    name: 'Mẫu',
    locator: 'https://www.reddit.com/r/game/comments/abc/title/',
    settings: {
      topic: 'Bạn thích trò nào?',
      comments: '2 | @Minh | Tôi thích xếp hình.\n1 | @Hoa | Còn tôi thích cờ vua.',
    },
  })
  const dir = await mkdtemp(join(tmpdir(), 'card-browser-'))
  let bytes
  try {
    const file = join(dir, 'background.mp4')
    await runProgram('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x90:duration=1',
      '-c:v',
      'libx264',
      '-threads',
      '1',
      file,
    ])
    bytes = await readFile(file)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  const { url: backgroundId } = await api('media', bytes, { 'content-type': 'video/mp4' })
  await api('automation/recipes', {
    name: 'Mẫu nghe thử',
    sourceId,
    enabled: true,
    approval: 'auto',
    targets: [{ accountId, format: 'shorts', mode: 'manual' }],
    media: {
      enabled: true,
      template: 'thread_comments',
      layout: 'framed',
      voiceMode: 'rotate',
      rightsConfirmed: true,
      backgroundId,
    },
  })
  await page.goto(studio.origin + '/#automation')
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  await button(page, 'Dựng thử để duyệt').click()
  await button(page.getByRole('dialog'), 'Dựng thử để duyệt').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await studio.tick()
  const status = await (await page.request.get(studio.origin + '/api/automation')).json()
  expect(status.runs).toHaveLength(1)
  if (!status.capabilities.tts) {
    expect(status.runs[0].status).toBe('failed')
    return
  }
  expect(status.runs[0].status, status.runs[0].detail).toBe('review')
  await button(page, 'Làm mới').click()
  await button(page, 'Duyệt kết quả').click()
  const dialog = page.getByRole('dialog')
  await button(dialog, 'Xem media').click()
  const video = dialog.locator('video')
  await expect(video).toBeVisible()
  await expect.poll(() => video.evaluate((el) => el.readyState)).toBeGreaterThan(0)
  await button(dialog, 'Duyệt và đưa vào lịch').click()
  await button(dialog, 'Xác nhận duyệt').click()
  await expect(dialog).toBeHidden()
  const saved = await (await page.request.get(studio.origin + '/api/state')).json()
  expect(saved.posts[0].targets[0].format).toBe('shorts')
})
