import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Only the upstream source is replaced. Setup, secrets, parsing, scheduling and review use the normal server.
export const automationDeps = {
  acquireSource: async () => [
    {
      externalId: 'qa-source-entry',
      url: 'https://publisher.example/weekly',
      title: 'Điểm tin tự động QA',
      body: 'Nội dung nhận từ nguồn kiểm thử.',
      publishedAt: new Date().toISOString(),
      score: 9,
    },
  ],
  mediaCapabilities: async () => ({ ffmpeg: false, asr: false, tts: false }),
}
export async function verifyAutomation(page, automation, screenshot) {
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const modal = page.getByRole('dialog')
  await button('Tự động hóa').click()
  await page.getByRole('heading', { name: 'Tự động hóa', exact: true }).waitFor()
  await button('Nguồn nội dung').click()
  await button('Thêm nguồn').click()
  await modal.getByLabel('Tên', { exact: true }).fill('Nguồn QA')
  await modal.getByLabel('Loại nguồn').selectOption('public_html')
  await modal.getByLabel('URL trang danh sách hoặc hồ sơ HTTPS').fill('https://publisher.example/blog')
  const previewResponse = page.waitForResponse((r) => r.url().endsWith('/api/automation/preview-html'))
  await button('Đọc thử HTML', modal).click()
  const previewResult = await previewResponse
  assert.equal(previewResult.status(), 200, await previewResult.text())
  await modal.getByRole('link', { name: 'Điểm tin tự động QA' }).waitFor()
  await modal.getByLabel('Loại nguồn').selectOption('publisher_json')
  await modal.getByLabel('URL feed HTTPS').fill('https://publisher.example/news')
  const dummy = randomUUID()
  await modal.getByLabel('feedToken', { exact: true }).fill(dummy)
  await button('Lưu', modal).click()
  await modal.waitFor({ state: 'hidden' })
  await page.getByText('Nguồn QA', { exact: true }).waitFor()
  const response = await page.request.get(new URL('/api/automation', page.url()).href)
  const sourceState = await response.json()
  assert(!JSON.stringify(sourceState).includes(dummy), 'Source secret must never be read back')
  assert.deepEqual(sourceState.sources[0].secretKeys, ['feedToken'])
  await button('Theo dõi').click()
  await button('Chọn nguồn').click()
  await page.getByRole('checkbox', { name: /Nguồn QA/ }).check()
  await button('Lưu').click()
  await page.getByRole('heading', { name: 'Nguồn đang theo dõi (1)' }).waitFor()
  await automation.tick()
  await page.reload()
  await page.getByRole('link', { name: 'Xem bài gốc' }).waitFor()
  await screenshot('watch-inbox')
  await button('Tự động hóa').click()
  await button('Quy trình').click()
  await button('Tạo quy trình').click()
  await modal.getByLabel('Tên', { exact: true }).fill('Nguồn đến lịch QA')
  await modal.getByLabel('Cách chọn bài', { exact: true }).selectOption('hot')
  await button('Thêm đích đăng', modal).click()
  await button('Lưu', modal).click()
  await modal.waitFor({ state: 'hidden' })
  await button('Chạy ngay').click()
  await button('Xác nhận chạy', modal).click()
  await modal.waitFor({ state: 'hidden' })
  await page.getByRole('heading', { name: 'Lịch sử lấy nguồn' }).waitFor()
  await automation.tick()
  await button('Làm mới').click()
  await page.getByText('Điểm tin tự động QA', { exact: true }).waitFor()
  await button('Kế hoạch nội dung').click()
  await button('Thêm chủ đề').click()
  await modal.getByLabel('Tên chủ đề').fill('Tin theo nguồn QA')
  await button('Lưu', modal).click()
  await modal.waitFor({ state: 'hidden' })
  await page.getByRole('heading', { name: 'Lịch đề xuất 7 ngày' }).waitFor()
  await screenshot('planner-week')
  await button('Xem bản nháp').click()
  await modal.getByLabel('Nội dung để đăng').fill('Bản cuối đã biên tập trong giao diện.')
  await screenshot('automation-review')
  await button('Duyệt và đưa vào lịch', modal).click()
  await button('Xác nhận duyệt', modal).click()
  await modal.waitFor({ state: 'hidden' })
  await button('Kho bài viết').click()
  await page.getByText('Điểm tin tự động QA', { exact: true }).waitFor()
  const check = await page.request.get(new URL('/api/state', page.url()).href)
  const posts = (await check.json()).posts
  const saved = posts.find((p) => p.title === 'Điểm tin tự động QA')
  assert.equal(saved.targets[0].body, 'Bản cuối đã biên tập trong giao diện.')
  assert.equal(saved.targets[0].mode, 'manual')
  assert.equal(saved.targets[0].status, 'scheduled')
}
