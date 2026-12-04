import { randomBytes } from 'node:crypto'
import { test, expect } from '../fixture.mjs'

for (const [engine, model] of [
  ['ollama', 'qwen4:35b-a3b'],
  ['lmstudio', 'qwen4:35b-a3b'],
  ['codex', 'default'],
  ['hermes', 'hermes-agent'],
])
  test(
    'admin binds ' + engine + ' from the provider form and sees readiness and its local command',
    async ({ studio, page }) => {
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
      await post('device-agent/ai/poll', { engine, model }, auth)
      await page.goto(studio.origin + '/#automation')
      await page.getByRole('button', { name: 'Dịch vụ AI', exact: true }).click()
      const title = page.getByText('AI trên máy agent đã ghép', { exact: true })
      const row = title.locator('xpath=ancestor::*[.//button][1]')
      await row.getByRole('button', { name: 'Cấu hình', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Máy chạy AI', { exact: true }).selectOption(pair.id)
      await dialog.getByLabel('Chế độ worker', { exact: true }).selectOption(engine)
      if (engine === 'ollama' || engine === 'lmstudio') {
        await dialog.getByRole('button', { name: 'Chọn Qwen4-35B-A3B' }).click()
        await expect(dialog.getByRole('link', { name: /Cách tải Qwen4/ })).toBeVisible()
      }
      await expect(dialog.locator('input[name="model"]')).toHaveValue(model)
      if (engine === 'hermes') await expect(dialog.getByRole('link', { name: /Hermes/ })).toBeVisible()
      await expect(dialog.getByRole('status')).toContainText('Worker đã kết nối')
      await expect(dialog.locator('code')).toContainText('kenh-agent.exe ai ' + engine + ' ' + model)
      await dialog.getByRole('button', { name: 'Lưu', exact: true }).click()
      await expect(dialog).toBeHidden()
      const state = await (await page.request.get(studio.origin + '/api/automation')).json()
      expect(state.aiConfigs.find((c) => c.provider === 'agent')).toMatchObject({
        model,
        engine,
        deviceId: pair.id,
        hasKey: false,
      })
    },
  )
