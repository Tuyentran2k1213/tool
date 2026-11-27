import { vi } from './i18n/vi.mjs'
import { LIMIT } from './policy.mjs'
import { catalog, formatLabels } from './catalog.mjs'
import { fail, id, str, record, webUrl, digest, tx } from './storage.mjs'
import { requireAdmin } from './auth.mjs'
export const supportedFormats = Object.keys(formatLabels)
const SENSITIVE = /(?:secret|token|password|credential|private.?key|api.?key)/i
export function createChannels({ db, seal, unseal }, media) {
  const accountRow = (wid, aid) =>
    db.prepare('SELECT * FROM accounts WHERE workspace_id=? AND id=?').get(wid, aid)
  const configRow = (wid, p) =>
    db.prepare('SELECT * FROM configs WHERE workspace_id=? AND platform=?').get(wid, p)
  const platformStyle = (wid, p) =>
    db.prepare('SELECT style FROM platform_defaults WHERE workspace_id=? AND platform=?').get(wid, p)
      ?.style || ''
  function platforms(wid) {
    const custom = db
      .prepare('SELECT * FROM custom_platforms WHERE workspace_id=? ORDER BY name')
      .all(wid)
      .map((r) => ({
        id: r.id,
        label: r.name,
        formats: JSON.parse(r.formats),
        automatic: [],
        fields: [],
        guide: vi.manualPlatformGuide,
        url: '',
      }))
    return [...catalog, ...custom].map((p) => ({
      ...p,
      name: p.label,
      formats: p.formats.map((f) => ({ id: f, name: formatLabels[f] || f })),
    }))
  }
  const unpackConfig = (wid, p) => {
    const row = configRow(wid, p)
    return row ? unseal(row.encrypted, 'config:' + wid + ':' + p) : {}
  }
  const unpackAccount = (r) => unseal(r.encrypted, 'account:' + r.workspace_id + ':' + r.id)
  const visible = (r) => ({
    id: r.id,
    name: r.name,
    platform: r.platform,
    url: r.url,
    style: r.style,
    settings: JSON.parse(r.settings),
    secretKeys: Object.keys(unpackAccount(r)).sort(),
  })
  function get(wid, aid) {
    const r = accountRow(wid, aid)
    if (!r) return null
    const a = visible(r)
    const secrets = { ...unpackConfig(wid, r.platform), ...unpackAccount(r) }
    const identityFields = ['pageId', 'channelId', 'chatId', 'userId', 'siteId', 'author']
    const identity = identityFields.map((k) => a.settings[k] || '')
    const bindingKey = digest(
      JSON.stringify([
        wid,
        aid,
        a.platform,
        ...identity,
        a.settings.oauthSubject || secrets.accessToken || secrets.botToken || '',
      ]),
    )
    const uploadScope = (jobId) => 'youtube-upload:' + wid + ':' + aid + ':' + jobId
    return {
      ...a,
      config: a.settings,
      secrets,
      bindingKey,
      readMedia: (mid) => media.get(wid, mid),
      sealUploadState: (jobId, value) => seal(value, uploadScope(jobId)),
      unsealUploadState: (jobId, ciphertext) => unseal(ciphertext, uploadScope(jobId)),
    }
  }
  function mergeSecrets(current, changes) {
    const result = { ...current }
    for (const [k, v] of Object.entries(record(changes))) {
      if (v === null) {
        delete result[k]
        continue
      }
      if (v === '') continue
      result[k] = str(v, k, LIMIT.secretLength, true)
    }
    return result
  }
  function updateSecrets(wid, aid, changes, settings = {}) {
    const r = accountRow(wid, aid)
    if (!r) fail(404, vi.channelMissing)
    const secrets = mergeSecrets(unpackAccount(r), changes)
    db.prepare('UPDATE accounts SET encrypted=?,settings=? WHERE id=? AND workspace_id=?').run(
      seal(secrets, 'account:' + wid + ':' + aid),
      JSON.stringify({ ...JSON.parse(r.settings), ...settings }),
      aid,
      wid,
    )
  }
  function state(user) {
    const wid = user.workspaceId
    return {
      platforms: platforms(wid),
      accounts: db
        .prepare('SELECT * FROM accounts WHERE workspace_id=? ORDER BY name')
        .all(wid)
        .map(visible),
      configs: db
        .prepare('SELECT platform FROM configs WHERE workspace_id=?')
        .all(wid)
        .map((r) => ({
          platform: r.platform,
          style: platformStyle(wid, r.platform),
          secretKeys: Object.keys(unpackConfig(wid, r.platform)).sort(),
        })),
      styles: db.prepare('SELECT id,name,body FROM styles WHERE workspace_id=? ORDER BY name').all(wid),
    }
  }
  function route(path, b, user) {
    const wid = user.workspaceId
    if (path === '/api/platforms') {
      requireAdmin(user)
      const pid = 'custom_' + id(),
        name = str(b.name, vi.platform, LIMIT.platformNameLength, true)
      if (
        !Array.isArray(b.formats) ||
        !b.formats.length ||
        !b.formats.every((f) => supportedFormats.includes(f))
      )
        fail(400, vi.chooseFormats)
      db.prepare('INSERT INTO custom_platforms VALUES(?,?,?,?)').run(
        pid,
        wid,
        name,
        JSON.stringify([...new Set(b.formats)]),
      )
      return { id: pid }
    }
    if (path === '/api/styles') {
      requireAdmin(user)
      const sid = b.id ? str(b.id, 'style', 64, true) : id(),
        name = str(b.name, vi.styleName, 100, true),
        body = str(b.body, vi.styleBody, LIMIT.styleLength, true)
      if (b.id) {
        if (
          !db
            .prepare('UPDATE styles SET name=?,body=? WHERE workspace_id=? AND id=?')
            .run(name, body, wid, sid).changes
        )
          fail(404, vi.styleMissing)
      } else db.prepare('INSERT INTO styles VALUES(?,?,?,?)').run(sid, wid, name, body)
      return { id: sid }
    }
    if (!['/api/accounts', '/api/configs'].includes(path)) return null
    requireAdmin(user)
    const p = platforms(wid).find((p) => p.id === b.platform)
    if (!p) fail(400, vi.invalidPlatform)
    if (path === '/api/configs') {
      const reserved = ['accessToken', 'refreshToken', 'botToken', 'webhookSecret']
      if (Object.keys(record(b.secrets)).some((k) => reserved.includes(k)))
        fail(400, vi.accountSecretOnly)
      const data = mergeSecrets(unpackConfig(wid, p.id), b.secrets)
      return tx(db, () => {
        if (b.style !== undefined) {
          const sid = str(b.style, vi.style, 64)
          if (sid && !db.prepare('SELECT id FROM styles WHERE workspace_id=? AND id=?').get(wid, sid))
            fail(404, vi.styleMissing)
          db.prepare('INSERT OR REPLACE INTO platform_defaults VALUES(?,?,?)').run(wid, p.id, sid)
        }
        db.prepare('INSERT OR REPLACE INTO configs VALUES(?,?,?)').run(
          wid,
          p.id,
          seal(data, 'config:' + wid + ':' + p.id),
        )
        return { secretKeys: Object.keys(data) }
      })
    }
    const aid = b.id ? str(b.id, vi.account, 64, true) : id()
    const previous = accountRow(wid, aid)
    if (b.id && (!previous || previous.platform !== p.id)) fail(404, vi.channelMismatch)
    const incoming = record(b.settings),
      settings = { ...(previous ? JSON.parse(previous.settings) : {}) }
    for (const [key, v] of Object.entries(incoming)) {
      if (SENSITIVE.test(key) || p.fields.some((f) => f.key === key && f.secret))
        fail(400, vi.secretPrefix + key + vi.secretSuffix)
      if (['oauthExpiresAt', 'oauthSubject'].includes(key)) continue
      if (v === null) {
        delete settings[key]
        continue
      }
      settings[key] = str(v, key, LIMIT.styleLength)
    }
    const secrets = mergeSecrets(previous ? unpackAccount(previous) : {}, b.secrets)
    if (Object.hasOwn(b.secrets || {}, 'accessToken') && b.secrets.accessToken !== '') {
      delete settings.oauthSubject
      delete settings.oauthExpiresAt
      delete secrets.refreshToken
    }
    const encrypted = seal(secrets, 'account:' + wid + ':' + aid)
    const values = [
      str(b.name, vi.channelName, 100, true),
      str(b.style, vi.style, LIMIT.styleLength),
      webUrl(b.url),
      JSON.stringify(settings),
      encrypted,
    ]
    if (previous)
      db.prepare(
        'UPDATE accounts SET name=?,style=?,url=?,settings=?,encrypted=? WHERE workspace_id=? AND id=?',
      ).run(...values, wid, aid)
    else
      db.prepare(
        'INSERT INTO accounts(name,style,url,settings,encrypted,workspace_id,id,platform) VALUES(?,?,?,?,?,?,?,?)',
      ).run(...values, wid, aid, p.id)
    return { id: aid }
  }
  function renderStyle(wid, a, body, title) {
    const selected = a.style || platformStyle(wid, a.platform)
    const style =
      (selected &&
        db.prepare('SELECT body FROM styles WHERE workspace_id=? AND id=?').get(wid, selected)?.body) ||
      selected
    if (!style) return body
    const values = { title, account: a.name, platform: a.platform, body }
    const result = style.replace(/\{(title|account|platform|body)\}/g, (_, k) => values[k])
    return style.includes('{body}') ? result : [body, result].filter(Boolean).join('\n\n')
  }
  return { state, route, get, platforms, updateSecrets, renderStyle }
}
