import { createReadStream } from 'node:fs'
import { fail } from './storage.mjs'
const GRANT_MS = 21_600_000,
  PARTIAL = 206,
  RANGE_ERROR = 416
const scope = 'public-delivery-media/v1'
export function mediaAccess(store, media, origin, clock) {
  const usable =
    origin.startsWith('https://') &&
    !['localhost', '[::1]', '127.0.0.1'].includes(new URL(origin).hostname)
  function check(wid, format, url) {
    const f = media.get(wid, url.slice('local:'.length)),
      type = format === 'photo' ? 'image/' : 'video/'
    return usable && f?.mime.startsWith(type) && ['photo', 'reel', 'video'].includes(format)
  }
  function link(job) {
    const mid = job.mediaUrl.slice('local:'.length)
    const grant = store.seal(
      { id: job.id, mid, wid: job.workspaceId, expires: clock() + GRANT_MS },
      scope,
    )
    return origin + '/published-media/' + Buffer.from(grant).toString('base64url') + '/' + mid
  }
  function publicFile(token, mid) {
    let g
    try {
      g = store.unseal(Buffer.from(token, 'base64url').toString(), scope)
    } catch {
      fail(404, 'Không tìm thấy tệp.')
    }
    if (
      g.mid !== mid ||
      g.expires <= clock() ||
      !store.db
        .prepare(
          "SELECT 1 FROM delivery_jobs WHERE workspaceId=? AND id=? AND mediaUrl=? AND mode='api' AND status IN ('sending','scheduled','published','needs_review')",
        )
        .get(g.wid, g.id, 'local:' + mid)
    )
      fail(404, 'Liên kết đã hết hạn.')
    return media.get(g.wid, mid)
  }
  return { check, link, publicFile }
}
export function sendAsset(file, req, reply) {
  if (!file) fail(404, 'Không tìm thấy tệp.')
  reply.type(file.mime).header('Cache-Control', 'private, no-store').header('Accept-Ranges', 'bytes')
  let start = 0,
    end = file.size - 1
  if (req.headers.range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    if (m && (m[1] || m[2])) {
      if (m[1]) {
        start = Number(m[1])
        if (m[2]) end = Math.min(end, Number(m[2]))
      } else start = Math.max(0, file.size - Number(m[2]))
    } else start = file.size
    if (!Number.isSafeInteger(start) || start > end || start >= file.size)
      return reply
        .code(RANGE_ERROR)
        .header('Content-Range', 'bytes */' + file.size)
        .send()
    reply.code(PARTIAL).header('Content-Range', 'bytes ' + start + '-' + end + '/' + file.size)
  }
  reply.header('Content-Length', end - start + 1)
  return req.method === 'HEAD'
    ? reply.send()
    : reply.send(createReadStream(file.filename, { start, end }))
}
