import { existsSync } from 'node:fs'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createApp } from '../../backend/app.mjs'
import { verifyOperations } from './operations-fixture.mjs'
import { automationDeps, verifyAutomation } from './automation-fixture.mjs'

const probe = createServer()
await new Promise((r) => probe.listen(0, '127.0.0.1', r))
const port = probe.address().port
await new Promise((r) => probe.close(r))
const origin = 'http://127.0.0.1:' + port
const local = await mkdtemp(join(tmpdir(), 'kenh-ui-test-'))
const tempSecret = randomBytes(32).toString('hex')
const password = randomBytes(20).toString('hex')
const { app, automation } = createApp({
  secret: tempSecret,
  dir: local,
  origin,
  scheduler: false,
  automationDeps,
})
const candidates =
  process.platform === 'win32'
    ? [
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser']
const executablePath = process.env.BROWSER_EXECUTABLE || candidates.find(existsSync)
let browser
try {
  if (!existsSync(fileURLToPath(new URL('../dist/index.html', import.meta.url))))
    throw Error('Run npm run build first')
  await app.listen({ port, host: '127.0.0.1' })
  browser = await chromium.launch({ headless: true, executablePath })
  const page = await browser.newPage({ viewport: { width: 1400, height: 925 }, locale: 'vi-VN' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const screenshot = async (name) => {
    if (process.env.QA_SCREENSHOTS) {
      await mkdir(process.env.QA_SCREENSHOTS, { recursive: true })
      await page.screenshot({ path: join(process.env.QA_SCREENSHOTS, name + '.png') })
    }
  }
  await page.goto(origin)
  await page.getByRole('heading', { name: 'Thiết lập quản trị viên' }).waitFor()
  await screenshot('bootstrap')
  await page.getByLabel('Tên', { exact: true }).fill('Linh QA')
  await page.getByLabel('Tên không gian').fill('Biên tập QA')
  await page.getByLabel('Email', { exact: true }).fill('qa@example.test')
  await page.getByLabel(/Mật khẩu mới/).fill(password)
  await page.getByLabel('Secret khởi tạo').fill(tempSecret)
  await page.getByRole('button', { name: 'Thiết lập quản trị viên' }).click()
  await page.getByRole('heading', { name: 'Lịch nội dung' }).waitFor()
  await page.getByRole('button', { name: 'Tài khoản kênh', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm tài khoản', exact: true }).click()
  await page.getByLabel('Nền tảng', { exact: true }).selectOption('facebook_group')
  await page.getByLabel('Tên hiển thị').fill('Nhóm thử nghiệm')
  await page.getByLabel('Liên kết kênh hoặc nhóm').fill('https://www.facebook.com/groups/123456/')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await page.getByText('Nhóm thử nghiệm', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Lịch nội dung', exact: true }).click()
  await page.getByRole('button', { name: 'Soạn bài', exact: true }).first().click()
  await page.getByLabel('Tiêu đề nội bộ').fill('Lịch nội dung tuần')
  await page.getByLabel('Nội dung chung', { exact: true }).fill('Bản nháp dùng cho kiểm thử xuất bản.')
  await page.getByLabel(/Nhóm thử nghiệm/).check()
  await page.getByRole('checkbox', { name: 'Lên lịch', exact: true }).check()
  const now = new Date(Date.now() + 3600000)
  await page
    .getByLabel('Ngày giờ đăng')
    .fill(new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16))
  await page.getByRole('button', { name: 'Lên lịch', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await screenshot('calendar-desktop')
  await page.getByRole('button', { name: 'Kho bài viết', exact: true }).click()
  await page.getByText('Lịch nội dung tuần', { exact: true }).waitFor()
  await page.getByRole('button', { name: /Xem chi tiết/ }).click()
  await page.getByRole('dialog').getByText('Đã lên lịch', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Đóng', exact: true }).click()
  const response = await page.request.get(origin + '/api/state')
  const data = await response.json()
  assert.equal(data.accounts[0].platform, 'facebook_group')
  assert.equal(data.posts[0].targets[0].mode, 'manual')
  await verifyOperations(page, local, data.posts[0].targets[0].id, screenshot)
  await verifyAutomation(page, automation, screenshot)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Mở điều hướng' }).click()
  await page.getByRole('button', { name: 'Lịch nội dung', exact: true }).click()
  await screenshot('calendar-mobile')
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'mobile horizontal overflow',
  )
  await page.getByRole('button', { name: 'Soạn bài', exact: true }).first().click()
  await page.getByLabel('Tiêu đề nội bộ').fill('Di động')
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS: bootstrap, account setup, schedule, source automation, review, reconciliation, retry, cancellation, event history, mobile navigation and mobile draft.',
  )
} finally {
  await browser?.close()
  await app.close()
  await rm(local, { recursive: true, force: true })
}
