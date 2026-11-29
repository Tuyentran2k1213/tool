import { FEED_BYTES, sourceError } from './network.mjs'
const API_TIMEOUT = 20_000
const jsonHeaders = { 'Content-Type': 'application/json' }
export const bearer = (token) => ({ Authorization: 'Bearer ' + token })
export function requireSecret(...values) {
  const key = values.find((v) => typeof v === 'string' && v.trim())
  if (!key) sourceError('Chưa lưu khóa hoặc token đọc cho nguồn này.')
  return key.trim()
}
export function nativeApi(fetchImpl, base, headers = {}, { listing = false } = {}) {
  return async function read(path, params = {}, body) {
    const url = new URL(path, base)
    if (url.origin !== new URL(base).origin) sourceError('Endpoint không thuộc nhà cung cấp.')
    for (const [key, value] of Object.entries(params))
      if (value != null) url.searchParams.set(key, String(value))
    let res
    try {
      res = await fetchImpl(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? headers : { ...jsonHeaders, ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(API_TIMEOUT),
      })
    } catch {
      sourceError('Không kết nối được API nguồn.', 502)
    }
    if (!res.ok || Number(res.headers.get('content-length')) > FEED_BYTES) {
      await res.body?.cancel().catch(() => {})
      sourceError('API nguồn từ chối yêu cầu hoặc phản hồi quá lớn (HTTP ' + res.status + ').', 502)
    }
    const chunks = []
    let size = 0
    try {
      for await (const chunk of res.body) {
        size += chunk.length
        if (size > FEED_BYTES) sourceError('Phản hồi API vượt giới hạn.', 502)
        chunks.push(Buffer.from(chunk))
      }
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!parsed || typeof parsed !== 'object' || (!listing && Array.isArray(parsed)))
        sourceError('API nguồn trả về phản hồi không hợp lệ.', 502)
      return parsed
    } catch (e) {
      if (e.status) throw e
      sourceError('API nguồn trả về phản hồi không hợp lệ.', 502)
    }
  }
}
