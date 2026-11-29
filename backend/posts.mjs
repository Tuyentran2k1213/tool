import { vi } from './i18n/vi.mjs'
import { TIME, LIMIT, LOCAL_MEDIA_PREFIX } from './policy.mjs'
import { str, webUrl, fail, id, tx, digest } from './storage.mjs'
const MAX_TARGETS = 50,
  MAX_SERIES = 52,
  DAY_MS = 86_400_000
function whole(value, low, high, label) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < low || n > high) fail(400, vi.checkPrefix + label + '.')
  return n
}
export function createPosts(db, channels, delivery, media) {
  const jobsFor = (jobs, postId) => jobs.filter((job) => job.idempotencyKey?.startsWith(postId + ':'))
  function list(wid, jobs = delivery.list(wid)) {
    const groups = new Map()
    for (const job of jobs) {
      const key = job.idempotencyKey?.split(':')[0]
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(job)
    }
    return db
      .prepare(
        'SELECT id,title,body,scheduled_at scheduledAt,created_at createdAt,source_url sourceUrl,targets,series_id seriesId FROM posts WHERE workspace_id=? ORDER BY created_at DESC,rowid DESC',
      )
      .all(wid)
      .map((post) => {
        const saved = JSON.parse(post.targets),
          jobs = groups.get(post.id) || []
        return {
          ...post,
          targets: saved.map((t, i) => {
            const job = jobs.find((j) => j.idempotencyKey === post.id + ':' + i)
            return job ? { ...t, ...job, detail: job.detail || '' } : { ...t, status: 'draft' }
          }),
        }
      })
  }
  function validateTargets(b, wid) {
    if (!Array.isArray(b.targets) || b.targets.length > MAX_TARGETS) fail(400, vi.invalidTargetList)
    const used = new Set(),
      platforms = channels.platforms(wid)
    return b.targets.map((t) => {
      if (!t || typeof t !== 'object') fail(400, vi.invalidTarget)
      const a = channels.get(wid, str(t.accountId, vi.channel, 64, true))
      if (!a) fail(404, vi.wrongWorkspaceChannel)
      const key = a.id + ':' + t.format
      if (used.has(key)) fail(400, vi.duplicateTarget)
      used.add(key)
      const p = platforms.find((p) => p.id === a.platform),
        mode = t.mode || 'manual'
      if (
        !p?.formats.some((f) => f.id === t.format) ||
        !['manual', 'api'].includes(mode) ||
        (mode === 'api' && !p.automatic.includes(t.format))
      )
        fail(400, vi.unsupportedFormat)
      let mediaUrl = str(t.mediaUrl, vi.file, LIMIT.urlLength)
      if (mediaUrl.startsWith(LOCAL_MEDIA_PREFIX)) {
        if (!media.get(wid, mediaUrl.slice(LOCAL_MEDIA_PREFIX.length)))
          fail(404, vi.workspaceMediaMissing)
      } else mediaUrl = webUrl(mediaUrl)
      const override = str(t.body, vi.overrideBody, LIMIT.bodyLength)
      const body = override || channels.renderStyle(wid, a, b.body, b.title)
      return {
        accountId: a.id,
        format: t.format,
        mode,
        body,
        overrideBody: override,
        mediaUrl,
        replyTo: str(t.replyTo, vi.parentPost, LIMIT.replyIdLength),
      }
    })
  }
  function save(b, wid) {
    const requestKey = b.clientRequestId ? str(b.clientRequestId, vi.requestId, 100, true) : null
    const signature = requestKey ? digest(JSON.stringify(b)) : null
    if (requestKey) {
      const cached = db
        .prepare('SELECT result FROM requests WHERE workspace_id=? AND key=?')
        .get(wid, requestKey)
      if (cached) {
        const prior = JSON.parse(cached.result)
        if (prior.signature && prior.signature !== signature)
          fail(409, 'Mã yêu cầu đã dùng cho nội dung khác.')
        return prior.result || prior
      }
    }
    const pid = b.id ? str(b.id, vi.post, 64, true) : id(),
      title = str(b.title, vi.title, LIMIT.titleLength, true),
      body = str(b.body, vi.body, LIMIT.bodyLength),
      sourceUrl = webUrl(b.sourceUrl)
    const old = b.id
      ? db.prepare('SELECT * FROM posts WHERE id=? AND workspace_id=?').get(pid, wid)
      : null
    if (b.id && !old) fail(404, vi.postMissing)
    const when = b.scheduledAt ? new Date(b.scheduledAt) : null
    if (when && (!Number.isFinite(when.getTime()) || when.getTime() < Date.now() - TIME.minute))
      fail(400, vi.scheduleFuture)
    const count = whole(b.repeatCount ?? 1, 1, MAX_SERIES, vi.repeatCount),
      days = whole(b.repeatDays ?? 1, 1, LIMIT.repeatIntervalDays, vi.intervalDays)
    if (count > 1 && (!when || old)) fail(400, vi.seriesRequiresStart)
    const targets = validateTargets({ ...b, title, body }, wid)
    if (when && !targets.length) fail(400, vi.selectChannel)
    const now = new Date().toISOString(),
      series = count > 1 ? id() : (old?.series_id ?? null),
      ids = []
    return tx(db, () => {
      if (old) {
        if (old.scheduled_at)
          for (const j of jobsFor(delivery.list(wid), pid)) delivery.removeForEdit(wid, j.id)
        db.prepare('DELETE FROM posts WHERE workspace_id=? AND id=?').run(wid, pid)
      }
      for (let n = 0; n < count; n++) {
        const postId = n === 0 ? pid : id(),
          at = when ? new Date(when.getTime() + n * days * DAY_MS).toISOString() : null
        db.prepare('INSERT INTO posts VALUES(?,?,?,?,?,?,?,?,?)').run(
          postId,
          wid,
          title,
          body,
          at,
          old?.created_at || now,
          sourceUrl,
          JSON.stringify(targets),
          series,
        )
        if (at)
          targets.forEach((t, i) =>
            delivery.enqueue({
              ...t,
              title,
              workspaceId: wid,
              scheduledAt: at,
              idempotencyKey: postId + ':' + i,
            }),
          )
        ids.push(postId)
      }
      const result = { id: pid, ids }
      if (requestKey)
        db.prepare('INSERT INTO requests VALUES(?,?,?)').run(
          wid,
          requestKey,
          JSON.stringify({ signature, result }),
        )
      return result
    })
  }
  function route(path, b, user) {
    const wid = user.workspaceId
    if (path === '/api/posts') return save(b, wid)
    if (path === '/api/posts/cancel') {
      const jobs = jobsFor(delivery.list(wid), str(b.id, vi.post, 64, true))
      if (!jobs.length) fail(404, vi.noSchedule)
      return tx(db, () => {
        for (const j of jobs)
          delivery.operations.action(user, j.id, 'cancelled', () => delivery.cancel(wid, j.id))
        return { ok: true }
      })
    }
    if (path === '/api/targets/reconcile') return delivery.operations.reconcile(user, b)
    const actions = {
      '/api/targets/confirm': [
        'confirmed',
        (id) => delivery.complete(wid, id, str(b.remoteUrl, vi.remoteId, LIMIT.urlLength)),
      ],
      '/api/targets/retry': ['retried', (id) => delivery.retry(wid, id)],
      '/api/targets/cancel': ['cancelled', (id) => delivery.cancel(wid, id)],
    }
    if (Object.hasOwn(actions, path)) {
      const id = str(b.id, vi.destination, 64, true),
        [kind, perform] = actions[path]
      return delivery.operations.action(user, id, kind, () => perform(id))
    }
    return null
  }
  return { route, list }
}
