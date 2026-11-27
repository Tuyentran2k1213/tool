import { requireAdmin } from './auth.mjs'
import { fail, str } from './storage.mjs'
const TIMEOUT_MS = 10_000
export async function setTelegramWebhook(user, body, origin, channels, fetchImpl) {
  requireAdmin(user)
  if (!origin.startsWith('https://')) fail(400, 'Telegram yêu cầu địa chỉ HTTPS công khai.')
  const a = channels.get(user.workspaceId, str(body.accountId, 'kênh', 64, true))
  if (a?.platform !== 'telegram') fail(404, 'Không tìm thấy kênh Telegram.')
  const { botToken, webhookSecret } = a.secrets
  if (
    !/^\d{1,30}:[A-Za-z0-9_-]{12,200}$/.test(botToken || '') ||
    !/^[A-Za-z0-9_-]{16,256}$/.test(webhookSecret || '')
  )
    fail(400, 'Kiểm tra botToken và webhookSecret của kênh.')
  const url = origin + '/hooks/telegram/' + user.workspaceId + '/' + a.id
  const result = await fetchImpl('https://api.telegram.org/bot' + botToken + '/setWebhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, secret_token: webhookSecret, allowed_updates: ['message'] }),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!result.ok || (await result.json()).ok !== true)
    fail(400, 'Telegram chưa chấp nhận webhook. Kiểm tra tên miền và quyền bot.')
  return { ok: true, url }
}
