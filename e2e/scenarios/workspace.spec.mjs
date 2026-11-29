import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'

const ownerName = 'Quản trị thử nghiệm'
const password = () => randomBytes(18).toString('hex')
const btn = (scope, name) => scope.getByRole('button', { name, exact: true })
const field = (scope, name) => scope.getByLabel(name, { exact: true })
async function state(page, origin) {
  const res = await page.request.get(origin + '/api/state')
  expect(res.status()).toBe(200)
  return res.json()
}

test('Hai kênh cùng nền tảng, chuỗi lịch, bảo mật khóa, lời mời và tách nhóm', async ({
  page,
  browser,
  studio,
}) => {
  const { origin } = studio
  const newPassword = password()
  const sentinel = password()
  const channels = ['Kênh miền Bắc', 'Kênh miền Nam']
  const title = 'Thông báo cuối tuần'
  const clientErrors = []
  page.on('pageerror', (error) => clientErrors.push(error.message))
  const ownerState = () => state(page, origin)
  await test.step('Chủ nhóm khởi tạo và kết nối hai tài khoản qua giao diện', async () => {
    await page.goto(origin)
    await field(page, 'Tên').fill(ownerName)
    await field(page, 'Tên không gian').fill('Nhóm xuất bản')
    await field(page, 'Email').fill('owner@example.test')
    await page.getByLabel(/Mật khẩu mới/).fill(newPassword)
    await field(page, 'Secret khởi tạo').fill(studio.secret)
    await btn(page, 'Thiết lập quản trị viên').click()
    await expect(page.getByRole('heading', { name: 'Lịch nội dung' })).toBeVisible()
    await btn(page.locator('main#main'), 'Hướng dẫn bắt đầu').click()
    await expect(page.getByRole('heading', { name: '1. Chọn tài khoản sẽ đăng' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Mở Facebook và đăng nhập' })).toHaveAttribute(
      'href',
      'https://www.facebook.com/login/',
    )
    await btn(page.locator('main#main'), 'Nguồn nội dung').click()
    await btn(page, 'Thêm nguồn').click()
    const sourceDialog = page.getByRole('dialog')
    await sourceDialog.getByRole('combobox').first().selectOption('threads_selection')
    await expect(sourceDialog.getByLabel('Nội dung nguyên văn của bài')).toBeVisible()
    await page.keyboard.press('Escape')
    await btn(page, 'Tài khoản kênh').click()
    for (const [index, name] of channels.entries()) {
      await btn(page, 'Thêm tài khoản').click()
      const panel = page.getByRole('dialog')
      await panel.getByRole('combobox', { name: 'Nền tảng', exact: true }).selectOption('facebook_page')
      await field(panel, 'Tên hiển thị').fill(name)
      await field(panel, 'ID số của Page').fill('1900' + index)
      await field(panel, 'Access token được chủ kênh cấp').fill(sentinel + index)
      await btn(panel, 'Lưu').click()
      await expect(panel).toBeHidden()
      await expect(page.getByText(name, { exact: true })).toBeVisible()
    }
    const data = await ownerState()
    expect(data.accounts.map((a) => a.name).sort()).toEqual(channels)
    expect(data.accounts.every((a) => a.secretKeys.includes('accessToken'))).toBe(true)
    expect(JSON.stringify(data).includes(sentinel)).toBe(false)
    expect((await page.content()).includes(sentinel)).toBe(false)
  })
  await test.step('Đặt ba lần đăng trên hai đích trong chế độ bàn giao', async () => {
    await btn(page, 'Kho bài viết').click()
    await btn(page, 'Soạn bài').first().click()
    const editor = page.getByRole('dialog')
    await field(editor, 'Tiêu đề nội bộ').fill(title)
    await field(editor, 'Nội dung chung').fill('Bản thử nội bộ cho hai kênh.')
    for (const name of channels) await editor.getByRole('checkbox', { name: new RegExp(name) }).check()
    await editor.getByRole('checkbox', { name: 'Lên lịch', exact: true }).check()
    const localTomorrow = await page.evaluate(() => {
      const date = new Date()
      date.setDate(date.getDate() + 1)
      date.setHours(9, 30, 0, 0)
      return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
    })
    await editor.getByLabel(/^Ngày giờ đăng/).fill(localTomorrow)
    await field(editor, 'Số lần đăng').fill('3')
    await field(editor, 'Khoảng cách ngày').fill('2')
    await btn(editor, 'Lên lịch').click()
    await expect(editor).toBeHidden()
    await expect(page.getByText(title, { exact: true })).toHaveCount(3)
    const data = await ownerState()
    const posts = data.posts.filter((p) => p.title === title)
    expect(posts).toHaveLength(3)
    expect(new Set(posts.map((p) => p.seriesId)).size).toBe(1)
    const times = posts.map((p) => Date.parse(p.scheduledAt)).sort()
    expect(times[2] - times[0]).toBe(4 * 86_400_000)
    expect(
      posts.flatMap((p) => p.targets).every((t) => t.status === 'scheduled' && t.mode === 'manual'),
    ).toBe(true)
    expect(posts.every((p) => new Set(p.targets.map((t) => t.accountId)).size === 2)).toBe(true)
  })
  await test.step('Hủy một kỳ và khởi động lại server vẫn giữ bài, cookie và trạng thái', async () => {
    await page
      .getByRole('button', { name: new RegExp('Xem chi tiết.*' + title) })
      .first()
      .click()
    const detail = page.getByRole('dialog')
    page.once('dialog', (d) => d.accept())
    await btn(detail, 'Hủy lịch').click()
    await expect
      .poll(
        async () =>
          (await ownerState()).posts.flatMap((p) => p.targets).filter((t) => t.status === 'cancelled')
            .length,
      )
      .toBe(2)
    await studio.restart()
    await page.reload()
    await btn(page, 'Kho bài viết').click()
    await expect(page.getByText(title, { exact: true })).toHaveCount(3)
    const after = await ownerState()
    expect(after.posts.flatMap((p) => p.targets).filter((t) => t.status === 'scheduled')).toHaveLength(
      4,
    )
    expect(after.accounts).toHaveLength(2)
  })
  await test.step('Người nhận lời mời trên di động chỉ thao tác trong nhóm được cấp quyền', async () => {
    await btn(page, 'Thành viên').click()
    await btn(page, 'Mời thành viên').click()
    const dialog = page.getByRole('dialog')
    await field(dialog, 'Email').fill('editor@example.test')
    await dialog.getByRole('combobox', { name: 'Vai trò', exact: true }).selectOption('editor')
    const invitation = page.waitForResponse(
      (r) => r.url() === origin + '/api/members' && r.request().method() === 'POST',
    )
    await btn(dialog, 'Mời thành viên').click()
    const result = await invitation
    expect(result.status()).toBe(200)
    const { token } = await result.json()
    const guest = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      locale: 'vi-VN',
    })
    try {
      const mobile = await guest.newPage()
      mobile.on('pageerror', (e) => clientErrors.push(e.message))
      await mobile.goto(origin + '/#invite=' + encodeURIComponent(token))
      await field(mobile, 'Tên').fill('Biên tập viên')
      await mobile.getByLabel(/Mật khẩu mới/).fill(password())
      await btn(mobile, 'Nhận lời mời').click()
      await expect(mobile.getByRole('heading', { name: 'Lịch nội dung' })).toBeVisible()
      await btn(mobile, 'Mở điều hướng').click()
      await btn(mobile, 'Kho bài viết').click()
      await expect(mobile.getByText(title, { exact: true })).toHaveCount(3)
      expect(
        await mobile.evaluate(
          () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
        ),
      ).toBe(true)
      const denied = await mobile.request.post(origin + '/api/accounts', {
        data: { platform: 'x', name: 'Sai quyền' },
      })
      expect(denied.status()).toBe(403)
      const shared = await state(mobile, origin)
      expect(JSON.stringify(shared).includes(sentinel)).toBe(false)
      const group = await mobile.request.post(origin + '/api/workspaces', {
        data: { name: 'Nhóm riêng của biên tập viên' },
      })
      expect(group.status()).toBe(200)
      await mobile.reload()
      const isolated = await state(mobile, origin)
      expect(isolated.accounts).toHaveLength(0)
      expect(isolated.posts).toHaveLength(0)
      expect(isolated.workspace.id).not.toBe(shared.workspace.id)
      expect(await mobile.getByText(title, { exact: true }).count()).toBe(0)
      const foreignWrite = await mobile.request.post(origin + '/api/posts', {
        data: {
          title: 'Đích ngoài nhóm',
          body: 'kiểm tra',
          targets: [{ accountId: shared.accounts[0].id, format: 'text', mode: 'manual' }],
        },
      })
      expect(foreignWrite.status()).toBe(404)
    } finally {
      await guest.close()
    }
  })
  expect(clientErrors).toEqual([])
})
