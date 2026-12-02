import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'

test('admin binds a connected AI worker from the provider form and sees readiness and its local command', async ({
  studio,
  page,
}) => {
  async function post(path, data, headers = {}) {
    const res = await page.request.post(studio.origin + '/api/' + path, { data, headers })
    expect(res.ok(), 'request ' + path + ' returned ' + res.status()).toBeTruthy()
    return res.json()
  }
  await post('bootstrap', {
    secret: studio.secret,
    email: 'ai@example.test',
    name: 'Biên tập',
    password: randomBytes(18).toString('hex'),
  })
  const pair = await post('devices/pair', { name: 'Laptop thử', accountIds: [] })
  const { token } = await post('device-agent/claim', { code: pair.code })
  const auth = { Authorization: 'Bearer ' + token }
  await post('device-agent/heartbeat', { platform: 'windows' }, auth)
  await post('device-agent/ai/poll', { engine: 'codex', model: 'default' }, auth)
  await page.goto(studio.origin + '/#automation')
  await page.getByRole('button', { name: 'Dịch vụ AI', exact: true }).click()
  const title = page.getByText('AI trên máy agent đã ghép', { exact: true })
  const row = title.locator('xpath=ancestor::*[.//button][1]')
  await row.getByRole('button', { name: 'Cấu hình', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Máy chạy AI', { exact: true }).selectOption(pair.id)
  await dialog.getByLabel('Chế độ worker', { exact: true }).selectOption('codex')
  await dialog.locator('input[name="model"]').fill('default')
  await expect(dialog.getByRole('status')).toContainText('Worker đã kết nối')
  await expect(dialog.locator('code')).toContainText('kenh-agent.exe ai codex default')
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(dialog).toBeHidden()
  const state = await (await page.request.get(studio.origin + '/api/automation')).json()
  expect(state.aiConfigs.find((c) => c.provider === 'agent')).toMatchObject({
    model: 'default',
    engine: 'codex',
    deviceId: pair.id,
    hasKey: false,
  })
})
