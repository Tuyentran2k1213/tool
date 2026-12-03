import { vi } from './i18n/vi.mjs'
import { LIMIT } from './policy.mjs'
import Fastify from 'fastify'
import { mkdirSync, createReadStream, statSync } from 'node:fs'
import { resolve, join, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, fail } from './storage.mjs'
import { createAuth } from './auth.mjs'
import { createMedia } from './media.mjs'
import { createChannels } from './channels.mjs'
import { createOAuth } from './oauth.mjs'
import { createPosts } from './posts.mjs'
import { createPostQueue } from './post-queue.mjs'
import { registerWatchHooks } from './automation/watch-hooks.mjs'
import { createAutomation } from './automation/runtime.mjs'
import { musicFile, voiceSample } from '../media-worker/reel-style.mjs'
import { mediaAccess, sendAsset } from './media-access.mjs'
import { createIntake } from './intake.mjs'
import { setTelegramWebhook } from './telegram-setup.mjs'
import { createDelivery } from './delivery.mjs'
import { deviceRoute, deviceArtifact, initDevices } from './devices.mjs'
const JSON_LIMIT = LIMIT.jsonBytes,
  AUTH_WINDOW = LIMIT.authWindowMs,
  AUTH_ATTEMPTS = 80,
  TICK_MS = 5000
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.zip': 'application/zip',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt',
  '.ico': 'image/x-icon',
}
const authPaths = new Set(['/api/login', '/api/register', '/api/bootstrap', '/api/device-agent/claim'])
export function createApp({
  secret,
  dir,
  origin,
  fetchImpl = fetch,
  automationDeps = {},
  scheduler = true,
  clock = Date.now,
}) {
  const expected = new URL(origin)
  const isLocal =
    expected.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(expected.hostname)
  if ((expected.protocol !== 'https:' && !isLocal) || expected.origin !== origin)
    throw Error(vi.invalidOrigin)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const store = openStore(join(dir, 'studio.sqlite'), secret),
    { db } = store
  const auth = createAuth(db, secret, origin),
    media = createMedia(db, join(dir, 'media'))
  const channels = createChannels(store, media),
    oauth = createOAuth(store, channels, origin, fetchImpl)
  const assets = mediaAccess(store, media, origin, clock)
  const delivery = createDelivery({
    assets,
    db,
    clock,
    fetchImpl,
    getAccount: (wid, aid) => {
      const a = channels.get(wid, aid)
      return a ? { ...a, refreshAuth: () => oauth.refresh(wid, aid) } : null
    },
  })
  const posts = createPosts(db, channels, delivery, media)
  const postQueue = createPostQueue(db, posts, clock)
  const automation = createAutomation({
    dir,
    postQueue,
    store,
    channels,
    posts,
    media,
    fetchImpl,
    clock,
    automationDeps,
  })
  const intake = createIntake(db, posts)
  initDevices(db)
  const app = Fastify({
    routerOptions: { maxParamLength: 1024 },
    logger: false,
    bodyLimit: JSON_LIMIT,
    requestTimeout: LIMIT.httpTimeoutMs,
  })
  const attempts = new Map()
  function sessionFor(req) {
    const session = auth.session(req.raw),
      expected = req.headers['x-workspace-id']
    if (expected !== undefined) {
      if (!session) fail(401, vi.signInRequired)
      if (session.workspaceId !== expected) fail(409, vi.workspaceChanged)
    }
    return session
  }
  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0]
    reply
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header('X-Frame-Options', 'DENY')
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
    if (path.startsWith('/api/') || path.startsWith('/hooks/'))
      reply.header('Cache-Control', 'no-store')
    if (req.headers.host !== expected.host) fail(400, vi.invalidHost)
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (
        (req.headers.origin && req.headers.origin !== origin) ||
        req.headers['sec-fetch-site'] === 'cross-site'
      )
        fail(403, vi.invalidRequestOrigin)
      if (
        path !== '/api/media' &&
        req.headers['content-length'] !== '0' &&
        req.method !== 'DELETE' &&
        !req.headers['content-type']?.startsWith('application/json')
      )
        fail(415, vi.jsonRequired)
    }
    if (authPaths.has(path)) {
      const key = req.ip + '|' + path,
        now = Date.now()
      const entry = attempts.get(key)
      if (entry && entry.until > now) {
        entry.count++
        if (entry.count > AUTH_ATTEMPTS) fail(429, vi.tooManyAttempts)
      } else {
        for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k)
        attempts.set(key, { count: 1, until: now + AUTH_WINDOW })
      }
    }
  })
  app.setErrorHandler((e, req, reply) => {
    const status = e.status || e.statusCode || 500
    if (status >= 500)
      console.error('Request failed:', req.method, req.routeOptions.url, e.code || e.name)
    reply.code(status).send({ error: status >= 500 ? vi.serverError : e.message })
  })
  const requireUser = (req) => {
    const u = sessionFor(req)
    if (!u) fail(401, vi.signInRequired)
    return u
  }
  const deviceArgs = (req, user) => ({
    getAccount: channels.get,
    db,
    user,
    method: req.method,
    path: req.url.split('?')[0],
    body: req.body || {},
    authorization: req.headers.authorization,
    origin,
  })
  app.get('/api/session', async (req) => auth.info(sessionFor(req)))
  app.get('/api/post-queue/:account', async (req) =>
    postQueue.view(requireUser(req).workspaceId, req.params.account),
  )
  app.post('/api/post-queue/settings', async (req) =>
    postQueue.configure(requireUser(req), req.body || {}),
  )
  app.post('/api/post-queue/schedule', async (req) =>
    postQueue.schedule(requireUser(req), req.body || {}),
  )
  app.get('/api/operations', async (req) =>
    delivery.operations.list(requireUser(req).workspaceId, req.query),
  )
  app.get('/api/operations/:id/history', async (req) =>
    delivery.operations.history(requireUser(req).workspaceId, req.params.id),
  )
  app.get('/api/state', async (req) => {
    const user = requireUser(req),
      wid = user.workspaceId
    const devices = deviceRoute({ ...deviceArgs(req, user), path: '/api/devices' }).data.devices || []
    const members = db
      .prepare(
        'SELECT u.id,u.name,u.email,m.role FROM members m JOIN users u ON m.user_id=u.id WHERE workspace_id=? ORDER BY u.name',
      )
      .all(wid)
    const compact = req.query.view === 'operations'
    const jobs = compact ? [] : delivery.list(wid)
    return {
      ...channels.state(user),
      posts: compact ? [] : posts.list(wid, jobs),
      replyJobs: jobs.filter((j) => j.idempotencyKey.startsWith('telegram:')),
      schedulerEnabled: scheduler,
      members,
      devices,
      workspace: auth.info(user).workspace,
    }
  })
  app.get('/api/oauth/start', async (req, reply) =>
    reply.redirect(oauth.start(requireUser(req), String(req.query.account || ''))),
  )
  app.get('/api/oauth/callback', async (req, reply) => {
    await oauth.callback(requireUser(req), req.query)
    return reply.redirect('/#accounts')
  })
  app.register(async (scoped) => {
    scoped.removeAllContentTypeParsers()
    scoped.addContentTypeParser('*', (_req, stream, done) => done(null, stream))
    scoped.post('/api/media', async (req) => media.upload(requireUser(req).workspaceId, req.raw))
  })
  app.get('/api/device-agent/browser/media/:id', async (req, reply) => {
    const job = deviceRoute({
      ...deviceArgs(req, null),
      path: '/api/device-agent/browser/item/' + req.params.id,
    })
    if (job.status !== 200) return reply.code(job.status).send(job.data)
    const { mediaUrl, workspaceId } = job.data
    if (!mediaUrl?.startsWith('local:')) fail(404, vi.workspaceMediaMissing)
    return sendAsset(media.get(workspaceId, mediaUrl.slice('local:'.length)), req, reply)
  })
  app.get('/api/media/:id/preview', async (req, reply) =>
    sendAsset(media.get(requireUser(req).workspaceId, req.params.id), req, reply),
  )
  app.get('/published-media/:grant/:id', async (req, reply) =>
    sendAsset(assets.publicFile(req.params.grant, req.params.id), req, reply),
  )
  registerWatchHooks({ app, store, watch: automation.watch, requireUser })
  app.get('/api/planner/items/:id', async (req) =>
    automation.planner.detail(requireUser(req).workspaceId, req.params.id),
  )
  app.get('/api/planner', async (req) => automation.planner.state(requireUser(req).workspaceId))
  app.get('/api/backgrounds/:id/poster', async (req, reply) => {
    requireUser(req)
    return sendAsset(automation.backgrounds.file(req.params.id, true), req, reply)
  })
  app.get('/api/backgrounds/:id', async (req, reply) => {
    requireUser(req)
    return sendAsset(automation.backgrounds.file(req.params.id), req, reply)
  })
  app.get('/api/automation/video-imports', async (req) =>
    automation.videos.list(requireUser(req).workspaceId),
  )
  app.get('/downloads/studio-youtube.py', async (_req, reply) =>
    reply
      .type('application/octet-stream')
      .header('content-disposition', 'attachment; filename="studio-youtube.py"')
      .send(
        createReadStream(
          fileURLToPath(new URL('../media-worker/youtube_download.py', import.meta.url)),
        ),
      ),
  )
  app.get('/api/reel-voices/:name', async (req, reply) => {
    requireUser(req)
    const file = voiceSample(req.params.name)
    if (!file) return reply.code(404).send()
    return reply.type('audio/mpeg').send(createReadStream(file))
  })
  app.get('/api/reel-music/:track', async (req, reply) => {
    requireUser(req)
    const file = musicFile(req.params.track)
    if (!file) return reply.code(404).send()
    return reply.type('audio/mpeg').send(createReadStream(file))
  })
  app.get('/api/automation', async (req) => automation.state(requireUser(req).workspaceId))
  for (const action of [
    'sources',
    'recipes',
    'daily-threads',
    'reel-outro',
    'ai',
    'run',
    'review',
    'retry',
    'watch',
    'preview-html',
    'video-import',
    'preview-conversation',
    'plan-rule',
    'plan-approve',
  ]) {
    app.post('/api/automation/' + action, async (req) =>
      automation.command(action, req.body || {}, requireUser(req)),
    )
  }
  app.get('/api/media/:id', async (req, reply) => {
    const user = requireUser(req)
    media.download(user.workspaceId, req.params.id, reply.raw)
    reply.hijack()
  })
  app.post('/hooks/telegram/:wid/:aid', async (req) =>
    delivery.acceptTelegramUpdate(
      req.params.wid,
      req.params.aid,
      req.headers['x-telegram-bot-api-secret-token'],
      req.body,
    ),
  )
  app.post('/api/telegram/webhook', async (req) =>
    setTelegramWebhook(requireUser(req), req.body || {}, origin, channels, fetchImpl),
  )
  app.route({
    method: ['POST', 'GET', 'DELETE', 'PATCH'],
    url: '/api/*',
    handler: async (req, reply) => {
      const path = req.url.split('?')[0],
        user = sessionFor(req),
        body = req.body ?? {}
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, vi.invalidData)
      const result = deviceRoute(deviceArgs(req, user))
      if (result) return reply.code(result.status).send(result.data)
      if (req.method !== 'POST') fail(404, vi.unknownAction)
      const values =
        (await auth.route(path, body, user, reply.raw)) ??
        channels.route(path, body, user) ??
        posts.route(path, body, user) ??
        intake.route(path, body, user)
      if (values === null) fail(404, vi.unknownAction)
      return values
    },
  })
  app.get('/agent/download/:target', async (req, reply) => {
    const file = deviceArtifact('/agent/download/' + req.params.target)
    if (!file) fail(404, vi.agentBuildMissing)
    return reply.type('application/octet-stream').send(createReadStream(file))
  })
  const frontend = fileURLToPath(new URL('../frontend/dist/', import.meta.url))
  app.get('/*', async (req, reply) => {
    const requested = req.params['*'] || 'index.html'
    if (requested === 'health') return { ok: true }
    const file = resolve(frontend, requested)
    const mime = MIME[extname(file)]
    if (!mime || !file.startsWith(resolve(frontend) + sep)) fail(404, vi.frontendBuildMissing)
    const info = statSync(file, { throwIfNoEntry: false })
    if (!info?.isFile()) fail(404, vi.frontendBuildMissing)
    if (mime === 'video/mp4') return sendAsset({ filename: file, mime, size: info.size }, req, reply)
    return reply.type(mime).send(createReadStream(file))
  })
  const active = new Set()
  const tick = () => {
    const run = Promise.resolve()
      .then(() => {
        intake.tick(clock())
        return Promise.all([delivery.tick(), automation.tick()])
      })
      .catch((e) => console.error('Scheduler:', e.code || e.name))
      .finally(() => active.delete(run))
    active.add(run)
  }
  const timer = scheduler ? setInterval(tick, TICK_MS) : null
  if (timer) timer.unref()
  app.addHook('onClose', async () => {
    clearInterval(timer)
    await automation.close()
    await Promise.all(active)
    db.close()
  })
  return { app, delivery, automation }
}
