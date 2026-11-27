import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'

// Uses only the per-test database created by the browser smoke harness.
export async function verifyOperations(page, fixtureDir, jobId, screenshot) {
  const db = new DatabaseSync(join(fixtureDir, 'studio.sqlite'))
  try {
    const updated = db
      .prepare(
        "UPDATE delivery_jobs SET status='needs_review', committed=1 WHERE id=? AND status='scheduled'",
      )
      .run(jobId)
    assert.equal(updated.changes, 1)
  } finally {
    db.close()
  }
  const stateFetches = []
  const observeState = (req) => {
    const url = new URL(req.url())
    if (url.pathname === '/api/state')
      stateFetches.push({ query: url.search, workspace: req.headers()['x-workspace-id'] })
  }
  page.on('request', observeState)
  await page.getByRole('button', { name: 'Theo dõi xuất bản', exact: true }).click()
  await page.getByRole('heading', { name: 'Theo dõi xuất bản' }).waitFor()
  await page.getByRole('article').first().waitFor()
  const beforeReload = stateFetches.length
  await page.reload()
  await page
    .getByLabel('Tài khoản', { exact: true })
    .getByRole('option', { name: 'Nhóm thử nghiệm' })
    .waitFor({ state: 'attached' })
  assert(stateFetches.length > beforeReload, 'initial operations route loaded metadata')
  const job = page.getByRole('article').filter({ hasText: 'Lịch nội dung tuần' })
  await job.getByRole('button', { name: 'Chi tiết xử lý' }).click()
  await job.getByRole('heading', { name: 'Lịch sử xử lý' }).waitFor()
  await job.getByText('Tạo lượt đăng', { exact: true }).waitFor()
  await screenshot('operations')
  await job.getByRole('button', { name: 'Xác minh kết quả', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Kết quả trên nền tảng').selectOption('not_published')
  await dialog
    .getByLabel('Ghi chú xác minh')
    .fill('Kiểm tra nội dung và lịch sử trên đúng kênh thử nghiệm.')
  const submit = dialog.getByRole('button', { name: 'Ghi nhận kết quả' })
  assert.equal(await submit.isDisabled(), true)
  await dialog.getByRole('checkbox').check()
  await submit.click()
  await dialog.waitFor({ state: 'hidden' })
  await job.locator('.op-summary').getByText('Thất bại', { exact: true }).waitFor()
  await job.getByText('Xác minh chưa có bài', { exact: true }).waitFor()
  // A negative reconciliation records the absence only. Scheduling the retry needs a second action.
  await job.getByRole('button', { name: 'Đưa vào hàng đợi lại', exact: true }).click()
  await dialog.getByRole('button', { name: 'Đưa vào hàng đợi lại', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await job.locator('.op-summary').getByText('Đã lên lịch', { exact: true }).waitFor()
  await job.getByText('Đã yêu cầu xử lý lại', { exact: true }).waitFor()
  await job.getByRole('button', { name: 'Hủy lượt đăng', exact: true }).click()
  await dialog.getByRole('button', { name: 'Hủy lượt đăng', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await job.locator('.op-summary').getByText('Đã hủy', { exact: true }).waitFor()
  await page.getByLabel('Trạng thái', { exact: true }).selectOption('needs_review')
  await page.getByRole('heading', { name: 'Chưa có lượt đăng phù hợp' }).waitFor()
  assert(
    stateFetches.every((req) => req.query === '?view=operations' && req.workspace),
    'operations never requested unpaginated state',
  )
  await page.getByRole('button', { name: 'Kho bài viết', exact: true }).click()
  await page.getByText('Lịch nội dung tuần', { exact: true }).waitFor()
  assert(
    stateFetches.some((req) => req.query === '' && req.workspace),
    'leaving operations restores complete post data',
  )
  page.off('request', observeState)
}
