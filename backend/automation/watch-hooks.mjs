import { createHmac, timingSafeEqual } from 'node:crypto'
import { requireAdmin } from '../auth.mjs'
import { fail, str } from '../storage.mjs'
import { LIMIT } from '../policy.mjs'
import { xChallenge, verifyXSignature, xPostEvents } from './x-watch.mjs'

const MIN_SECRET = 16,
  MAX_CHALLENGE = 512,
  kinds = new Set(['facebook', 'x'])
const same = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b))
export function registerWatchHooks({ app, store, watch, requireUser }) {
  const { db } = store
  db.exec(
    'CREATE TABLE IF NOT EXISTS watch_hooks(wid TEXT,kind TEXT,encrypted TEXT,PRIMARY KEY(wid,kind))',
  )
  const scope = (wid, kind) => 'watch-hook:' + wid + ':' + kind
  function credentials(wid, kind) {
    const row = db.prepare('SELECT encrypted FROM watch_hooks WHERE wid=? AND kind=?').get(wid, kind)
    return row ? store.unseal(row.encrypted, scope(wid, kind)) : null
  }
  const state = (wid) => Object.fromEntries([...kinds].map((k) => [k, !!credentials(wid, k)]))
  app.get('/api/watch', async (req) => {
    const wid = requireUser(req).workspaceId
    return { ...watch.state(wid), hooks: state(wid) }
  })
  app.post('/api/watch/hooks', async (req) => {
    const user = requireUser(req)
    requireAdmin(user)
    const wid = user.workspaceId,
      { kind, secret, verifyToken, disable } = req.body || {}
    if (!kinds.has(kind)) fail(400, 'Loại webhook không hợp lệ.')
    if (disable === true) {
      db.prepare('DELETE FROM watch_hooks WHERE wid=? AND kind=?').run(wid, kind)
      return { ok: true }
    }
    const key = str(secret, 'khóa ứng dụng', LIMIT.secretLength, true),
      token = kind === 'facebook' ? str(verifyToken, 'verify token', LIMIT.secretLength, true) : ''
    if (key.length < MIN_SECRET || (kind === 'facebook' && token.length < MIN_SECRET))
      fail(400, 'Khóa và verify token cần ít nhất 16 ký tự.')
    db.prepare('INSERT OR REPLACE INTO watch_hooks VALUES(?,?,?)').run(
      wid,
      kind,
      store.seal({ key, token }, scope(wid, kind)),
    )
    return { ok: true }
  })
  const path = '/hooks/watch/:kind/:wid'
  function config(req) {
    const { kind, wid } = req.params
    if (!kinds.has(kind)) fail(404, 'Webhook chưa được cấu hình.')
    return credentials(wid, kind) || fail(404, 'Webhook chưa được cấu hình.')
  }
  app.get(path, async (req, reply) => {
    const { kind } = req.params,
      { key, token } = config(req)
    if (kind === 'x') {
      const challenge = xChallenge(key, req.query.crc_token)
      if (!challenge) fail(400, 'CRC token không hợp lệ.')
      return challenge
    }
    const q = req.query
    if (q['hub.mode'] !== 'subscribe' || !same(q['hub.verify_token'], token))
      fail(403, 'Xác minh webhook thất bại.')
    return reply.type('text/plain').send(str(q['hub.challenge'], 'challenge', MAX_CHALLENGE, true))
  })
  app.register(async (scoped) => {
    scoped.removeAllContentTypeParsers()
    scoped.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) =>
      done(null, body),
    )
    scoped.post(path, async (req, reply) => {
      const { wid, kind } = req.params,
        { key } = config(req),
        raw = req.body
      if (!Buffer.isBuffer(raw)) fail(400, 'Thiếu nội dung webhook.')
      const valid =
        kind === 'facebook'
          ? same(
              req.headers['x-hub-signature-256'],
              'sha256=' + createHmac('sha256', key).update(raw).digest('hex'),
            )
          : verifyXSignature(key, raw, req.headers['x-twitter-webhooks-signature-oauth2'])
      if (!valid) fail(403, 'Chữ ký webhook không hợp lệ.')
      let body
      try {
        body = JSON.parse(raw.toString('utf8'))
      } catch {
        fail(400, 'Payload không hợp lệ.')
      }
      if (kind === 'x') watch.xEvents(wid, xPostEvents(body))
      else if (body?.object === 'page' && Array.isArray(body.entry)) {
        const pages = body.entry
          .filter(
            (e) =>
              typeof e?.id === 'string' &&
              Array.isArray(e.changes) &&
              e.changes.some(
                (c) =>
                  c?.field === 'feed' &&
                  c.value?.verb === 'add' &&
                  c.value?.post_id &&
                  ['post', 'status', 'share', 'photo', 'video', 'link', 'event'].includes(c.value.item),
              ),
          )
          .map((e) => e.id)
        if (pages.length) watch.wake(wid, 'facebook_page', pages)
      }
      return reply.code(200).send({ ok: true })
    })
  })
}
