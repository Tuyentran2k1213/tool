export const DELIVERY_STATE = Object.freeze({
  scheduled: 'scheduled',
  sending: 'sending',
  manual: 'awaiting_manual',
  published: 'published',
  review: 'needs_review',
  failed: 'failed',
  cancelled: 'cancelled',
})
export const TIME = Object.freeze({ second: 1000, minute: 60_000, hour: 3_600_000 })
const REQUEST_TIMEOUT = 25_000

export function deliveryError(message, state = DELIVERY_STATE.failed, delay = 0) {
  return Object.assign(new Error(message), { publicMessage: message, deliveryState: state, delay })
}
export function requireValue(value, label, pattern) {
  const string = typeof value === 'string' ? value.trim() : ''
  if (!string || (pattern && !pattern.test(string)))
    throw deliveryError('Kiểm tra cấu hình ' + label + '.')
  return string
}
export function bearer(token, contentType = 'application/json') {
  return { Authorization: 'Bearer ' + requireValue(token, 'access token'), 'Content-Type': contentType }
}
export async function request(
  fetchImpl,
  url,
  { method = 'POST', headers = {}, body, privateStage = false } = {},
) {
  // Fixed provider hosts are chosen by each adapter. Never follow a redirect with credentials.
  let response
  try {
    response = await fetchImpl(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      redirect: 'error',
    })
  } catch {
    if (privateStage) throw deliveryError('Lỗi kết nối trước bước xuất bản.')
    throw deliveryError(
      'Mất kết nối trong khi gửi. Kiểm tra trực tiếp trên kênh trước khi xác nhận.',
      DELIVERY_STATE.review,
    )
  }
  let data
  try {
    data = await response.json()
  } catch {
    data = null
  }
  if (response.status === 429) {
    const field = response.headers.get('retry-after')
    const seconds =
      data?.parameters?.retry_after ?? (field && /^\d+$/.test(field) ? Number(field) : null)
    const until = seconds ? Number(seconds) * TIME.second : Date.parse(field) - Date.now()
    throw deliveryError(
      'Nền tảng giới hạn tần suất, chờ lượt tiếp theo.',
      DELIVERY_STATE.scheduled,
      Number.isFinite(until) ? Math.max(TIME.minute, until) : TIME.minute,
    )
  }
  if (!response.ok) {
    const ambiguous = !privateStage && (response.status >= 500 || response.status === 408)
    const message = ambiguous
      ? 'Phản hồi chưa xác định, kiểm tra lịch sử bài trên kênh.'
      : 'Nền tảng từ chối yêu cầu. Kiểm tra quyền, nội dung và cấu hình tài khoản.'
    throw deliveryError(
      message + ' (HTTP ' + response.status + ')',
      ambiguous ? DELIVERY_STATE.review : DELIVERY_STATE.failed,
    )
  }
  return { data, headers: response.headers }
}
export function receipt(value) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !String(value).trim()) {
    throw deliveryError(
      'Nền tảng chưa trả về ID xác nhận. Kiểm tra trực tiếp trên kênh.',
      DELIVERY_STATE.review,
    )
  }
  return { id: String(value) }
}
export const numericId = /^\d{1,40}$/
export const objectId = /^[A-Za-z0-9_-]{1,200}$/
export function publicUrl(value) {
  try {
    const u = new URL(value)
    if (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      u.hostname.includes('.') &&
      !u.hostname.endsWith('.local')
    )
      return u.href
  } catch {
    /* handled below */
  }
  throw deliveryError('Cần URL HTTPS của tệp hoặc đường dẫn công khai.')
}
