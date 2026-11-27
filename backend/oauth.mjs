import { vi } from './i18n/vi.mjs'
import { TIME, LIMIT } from './policy.mjs'
import { createHash } from 'node:crypto'
import { token, digest, fail } from './storage.mjs'
import { requireAdmin } from './auth.mjs'
const META = 'https://graph.facebook.com/v27.0'
const THREADS = 'https://graph.threads.net'
const EXPIRY_MS = LIMIT.oauthPendingMs
const PROVIDERS = {
  youtube: {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    exchange: 'https://oauth2.googleapis.com/token',
    scope: ['youtube.upload', 'youtube.force-ssl', 'youtube.readonly']
      .map((s) => 'https://www.googleapis.com/auth/' + s)
      .join(' '),
  },
  x: {
    auth: 'https://x.com/i/oauth2/authorize',
    exchange: 'https://api.x.com/2/oauth2/token',
    scope: 'tweet.read tweet.write users.read offline.access',
  },
  threads: {
    auth: 'https://threads.net/oauth/authorize',
    exchange: THREADS + '/oauth/access_token',
    scope: 'threads_basic,threads_content_publish,threads_manage_replies',
  },
  facebook_page: {
    auth: 'https://www.facebook.com/v27.0/dialog/oauth',
    exchange: META + '/oauth/access_token',
    scope: 'pages_show_list,pages_read_engagement,pages_manage_posts,pages_manage_engagement',
  },
}
async function json(fetchImpl, url, options = {}) {
  let r
  try {
    r = await fetchImpl(url, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(LIMIT.oauthTimeoutMs),
    })
  } catch {
    fail(502, vi.providerUnavailable)
  }
  if (!r.ok) fail(400, vi.oauthHttpPrefix + r.status + vi.oauthHttpSuffix)
  return r.json()
}
export function createOAuth(store, channels, origin, fetchImpl = fetch) {
  const { db, seal, unseal } = store,
    redirect = origin + '/api/oauth/callback'
  db.exec(
    'CREATE TABLE IF NOT EXISTS oauth_pending(hash TEXT PRIMARY KEY,session_hash TEXT,workspace_id TEXT,account_id TEXT,expires INTEGER,encrypted TEXT)',
  )
  function start(user, aid) {
    requireAdmin(user)
    const a = channels.get(user.workspaceId, aid),
      p = PROVIDERS[a?.platform]
    if (!p) fail(400, vi.oauthUnsupported)
    if (!a.secrets.clientId || !a.secrets.clientSecret) fail(400, vi.oauthConfigNeeded)
    if (a.platform === 'facebook_page' && !/^\d+$/.test(a.config.pageId || ''))
      fail(400, vi.pageIdRequired)
    const state = token(),
      key = digest(state),
      verifier = token(),
      url = new URL(p.auth)
    const params = {
      client_id: a.secrets.clientId,
      redirect_uri: redirect,
      response_type: 'code',
      scope: p.scope,
      state,
    }
    if (['youtube', 'x'].includes(a.platform))
      Object.assign(params, {
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      })
    if (a.platform === 'youtube') Object.assign(params, { access_type: 'offline', prompt: 'consent' })
    url.search = new URLSearchParams(params)
    db.prepare('DELETE FROM oauth_pending WHERE expires<?').run(Date.now())
    db.prepare('INSERT INTO oauth_pending VALUES(?,?,?,?,?,?)').run(
      key,
      user.sessionHash,
      user.workspaceId,
      aid,
      Date.now() + EXPIRY_MS,
      seal({ verifier, bindingKey: a.bindingKey }, key),
    )
    return url.href
  }
  async function exchange(a, params) {
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' }
    if (a.platform === 'x')
      headers.Authorization =
        'Basic ' + Buffer.from(a.secrets.clientId + ':' + a.secrets.clientSecret).toString('base64')
    else Object.assign(params, { client_id: a.secrets.clientId, client_secret: a.secrets.clientSecret })
    return json(fetchImpl, PROVIDERS[a.platform].exchange, {
      method: 'POST',
      headers,
      body: new URLSearchParams(params),
    })
  }
  const scopedId = (expected, actual, label) => {
    if (!actual || (expected && expected !== String(actual)))
      fail(400, vi.oauthIdentityMismatch + label + '.')
    return String(actual)
  }
  async function callback(user, q) {
    requireAdmin(user)
    const key = digest(String(q.state || '')),
      row = db
        .prepare(
          'DELETE FROM oauth_pending WHERE hash=? AND session_hash=? AND workspace_id=? RETURNING *',
        )
        .get(key, user.sessionHash, user.workspaceId)
    if (!row || row.expires < Date.now() || !q.code) fail(400, vi.oauthStateExpired)
    const a = channels.get(user.workspaceId, row.account_id)
    if (!a) fail(404, vi.channelMissing)
    const params = { grant_type: 'authorization_code', redirect_uri: redirect, code: q.code }
    const pending = unseal(row.encrypted, key)
    if (a.bindingKey !== pending.bindingKey) fail(409, vi.oauthConfigChanged)
    if (['youtube', 'x'].includes(a.platform)) params.code_verifier = pending.verifier
    const result = await exchange(a, params)
    if (!result.access_token) fail(400, vi.providerTokenMissing)
    const bearer = { headers: { Authorization: 'Bearer ' + result.access_token } }
    const secrets = { accessToken: result.access_token, refreshToken: result.refresh_token || null }
    const settings = {
      oauthExpiresAt: result.expires_in ? String(Date.now() + result.expires_in * TIME.second) : '',
    }
    if (a.platform === 'youtube') {
      const r = await json(
        fetchImpl,
        'https://www.googleapis.com/youtube/v3/channels?part=id&mine=true',
        bearer,
      )
      settings.channelId = scopedId(a.config.channelId, r.items?.[0]?.id, 'YouTube channel ID')
    }
    if (a.platform === 'facebook_page') {
      const r = await json(fetchImpl, META + '/' + a.config.pageId + '?fields=id,access_token', bearer)
      scopedId(a.config.pageId, r.id, 'Page ID')
      if (!r.access_token) fail(400, vi.pagePublishDenied)
      secrets.accessToken = r.access_token
    }
    if (a.platform === 'threads')
      settings.userId = scopedId(a.config.userId, result.user_id, 'Threads user ID')
    if (a.platform === 'x') {
      const r = await json(fetchImpl, 'https://api.x.com/2/users/me', bearer)
      settings.userId = scopedId(a.config.userId, r.data?.id, 'X user ID')
    }
    settings.oauthSubject = settings.channelId || settings.userId || a.config.pageId
    const current = channels.get(user.workspaceId, a.id)
    if (current?.bindingKey !== a.bindingKey) fail(409, vi.channelChangedDuringOAuth)
    const member = db
      .prepare('SELECT role FROM members WHERE user_id=? AND workspace_id=?')
      .get(user.id, user.workspaceId)
    requireAdmin(member)
    channels.updateSecrets(user.workspaceId, a.id, secrets, settings)
  }
  const refreshing = new Map()
  async function refresh(wid, aid) {
    const a = channels.get(wid, aid)
    if (!a || !a.config.oauthExpiresAt || Number(a.config.oauthExpiresAt) > Date.now() + TIME.minute)
      return a
    if (!a.secrets.refreshToken || !['youtube', 'x'].includes(a.platform)) fail(400, vi.oauthExpired)
    const key = wid + ':' + aid
    if (refreshing.has(key)) return refreshing.get(key)
    const task = (async () => {
      const r = await exchange(a, {
        grant_type: 'refresh_token',
        refresh_token: a.secrets.refreshToken,
      })
      if (!r.access_token) fail(400, vi.reconnectRequired)
      const current = channels.get(wid, aid)
      if (
        current?.bindingKey !== a.bindingKey ||
        current?.secrets.refreshToken !== a.secrets.refreshToken
      )
        fail(409, vi.channelGrantChanged)
      channels.updateSecrets(
        wid,
        aid,
        { accessToken: r.access_token, refreshToken: r.refresh_token || a.secrets.refreshToken },
        {
          oauthExpiresAt: String(
            Date.now() + Number(r.expires_in || LIMIT.tokenFallbackSeconds) * TIME.second,
          ),
        },
      )
      return channels.get(wid, aid)
    })()
    refreshing.set(key, task)
    try {
      return await task
    } finally {
      refreshing.delete(key)
    }
  }
  return { start, callback, refresh }
}
