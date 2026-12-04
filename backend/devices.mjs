import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { installRoot, deviceLocation } from './device-location.mjs'
import { browserHandoff, initHandoffs } from './device-handoff.mjs'
import { agentAIRequest, agentStatus, forgetAgent } from './agent-ai.mjs'

const pairLifetime = 600_000
const onlineWindow = 90_000
const maxNameLength = 80
const codeBytes = 24
const hash = (value) => createHash('sha256').update(value).digest('hex')
const iso = (millis) => (millis == null ? null : new Date(millis).toISOString())
const fail = (status, error) => ({ status, data: { error } })
const ok = (data, status = 200) => ({ status, data })
const privileged = (role) => ['admin', 'owner'].includes(role)

export function initDevices(db) {
  initHandoffs(db)
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_devices (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, owner_id TEXT NOT NULL,
      name TEXT NOT NULL, code_hash TEXT UNIQUE, token_hash TEXT UNIQUE,
      expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, last_seen INTEGER,
      platform TEXT NOT NULL DEFAULT '', openclaw_version TEXT NOT NULL DEFAULT '',
      account_ids TEXT NOT NULL DEFAULT '[]'
    );
    CREATE INDEX IF NOT EXISTS agent_devices_owner ON agent_devices(workspace_id, owner_id);
  `)
  if (
    !db
      .prepare('PRAGMA table_info(agent_devices)')
      .all()
      .some((c) => c.name === 'install_root')
  )
    db.exec("ALTER TABLE agent_devices ADD COLUMN install_root TEXT NOT NULL DEFAULT ''")
}

function view(row, now) {
  return {
    id: row.id,
    name: row.name,
    installRoot: row.install_root,
    directories: deviceLocation(row.id, row.install_root),
    platform: row.platform,
    openClawVersion: row.openclaw_version,
    accountIds: JSON.parse(row.account_ids),
    pending: Boolean(row.code_hash),
    expiresAt: row.code_hash ? iso(row.expires_at) : null,
    lastSeen: iso(row.last_seen),
    createdAt: iso(row.created_at),
    online: row.last_seen != null && now - row.last_seen < onlineWindow,
  }
}

function validateAccountIds(db, ids, workspaceId) {
  if (
    !Array.isArray(ids) ||
    ids.length > 100 ||
    ids.some((id) => typeof id !== 'string' || !id || id.length > 128)
  )
    return null
  const valid = db.prepare('SELECT 1 FROM accounts WHERE workspace_id=? AND id=?')
  const unique = [...new Set(ids)]
  return unique.every((id) => valid.get(workspaceId, id)) ? unique : null
}

function safeOrigin(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    return null
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    !/^[\w.:[\]-]+$/.test(url.host) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  )
    return null
  return url.origin
}

export function deviceArtifact(path) {
  const matched = /^\/agent\/download\/(windows|linux|darwin)-(amd64|arm64)$/.exec(path)
  if (!matched) return null
  const file = fileURLToPath(
    new URL(
      '../agent/dist/' + matched[1] + '-' + matched[2] + (matched[1] === 'windows' ? '.exe' : ''),
      import.meta.url,
    ),
  )
  return existsSync(file) ? file : null
}

function commands(origin, id, code, installOpenClaw, configureBrowser, root) {
  const dirs = deviceLocation(id, root)
  let sums
  try {
    sums = JSON.parse(readFileSync(new URL('../agent/dist/checksums.json', import.meta.url), 'utf8'))
  } catch {
    return null
  }
  for (const os of ['windows', 'linux', 'darwin']) {
    for (const arch of ['amd64', 'arm64']) {
      if (!/^[0-9a-f]{64}$/.test(sums[os + '-' + arch])) return null
    }
  }
  const endpoint = origin + '/agent/download/'
  const extra =
    (installOpenClaw ? ' --setup-openclaw' : '') + (configureBrowser ? ' --configure-browser' : '')
  const args = `connect --server '${origin}' --code '${code}'${extra}`
  const windows = [
    "$ErrorActionPreference = 'Stop'",
    '$agentDir = ' + dirs.windows,
    '[void](New-Item -ItemType Directory -Path $agentDir -Force)',
    "$agentFile = Join-Path $agentDir 'kenh-agent.exe'",
    '$cpu = if ($env:PROCESSOR_ARCHITEW6432) {$env:PROCESSOR_ARCHITEW6432} else {$env:PROCESSOR_ARCHITECTURE}',
    `switch ($cpu) { 'AMD64' {$arch='amd64';$sum='${sums['windows-amd64']}'} 'ARM64' {$arch='arm64';$sum='${sums['windows-arm64']}'} default {throw 'Unsupported CPU'} }`,
    `Invoke-WebRequest -UseBasicParsing -Uri ('${endpoint}windows-'+$arch) -OutFile $agentFile`,
    "if ((Get-FileHash -Algorithm SHA256 -LiteralPath $agentFile).Hash -ne $sum) { throw 'Agent checksum mismatch' }",
    `& $agentFile ${args}`,
  ].join('; ')
  const unix = [
    'umask 077',
    'agent_dir=' + dirs.unix,
    'mkdir -p "$agent_dir"',
    'case "$(uname -m)" in x86_64) arch=amd64;; aarch64|arm64) arch=arm64;; *) echo \'Unsupported CPU\'; false;; esac',
    'case "$(uname -s)" in Linux) os=linux;; Darwin) os=darwin;; *) echo \'Unsupported OS\'; false;; esac',
    'target="$os-$arch"',
    `case "$target" in linux-amd64) sum=${sums['linux-amd64']};; linux-arm64) sum=${sums['linux-arm64']};; darwin-amd64) sum=${sums['darwin-amd64']};; darwin-arm64) sum=${sums['darwin-arm64']};; esac`,
    `curl -fSs '${endpoint}'"$target" -o "$agent_dir/kenh-agent"`,
    '(cd "$agent_dir" && if command -v sha256sum >/dev/null; then printf "%s  kenh-agent\\n" "$sum" | sha256sum -c -; else printf "%s  kenh-agent\\n" "$sum" | shasum -a 256 -c -; fi)',
    'chmod 700 "$agent_dir/kenh-agent"',
    `"$agent_dir/kenh-agent" ${args}`,
  ].join(' && ')
  return { windows, unix }
}

function deviceIdentity(db, authorization) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization ?? '')
  if (!match) return null
  return db
    .prepare(
      `SELECT d.* FROM agent_devices d
    JOIN members m ON m.workspace_id=d.workspace_id AND m.user_id=d.owner_id
    WHERE d.token_hash=? AND m.role IN ('owner','admin')`,
    )
    .get(hash(match[1]))
}

function agentRoute({ db, method, path, body = {}, authorization, getAccount }, now) {
  if (method === 'POST' && path === '/api/device-agent/claim') {
    const code = body?.code
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(code))
      return fail(401, 'Mã ghép máy không hợp lệ hoặc đã hết hạn.')
    const token = randomBytes(32).toString('base64url')
    const device = db
      .prepare(
        `UPDATE agent_devices SET token_hash=?, code_hash=NULL
      WHERE code_hash=? AND expires_at>? AND EXISTS (
        SELECT 1 FROM members WHERE workspace_id=agent_devices.workspace_id
        AND user_id=agent_devices.owner_id AND role IN ('owner','admin')
      ) RETURNING id,name`,
      )
      .get(hash(token), hash(code), now)
    return device
      ? ok({ ...device, token }, 201)
      : fail(401, 'Mã ghép máy không hợp lệ hoặc đã hết hạn.')
  }
  const device = deviceIdentity(db, authorization)
  if (!device) return fail(401, 'Máy đã ngắt kết nối hoặc quyền đã bị thu hồi.')
  if (method === 'POST' && path.startsWith('/api/device-agent/ai/'))
    return agentAIRequest(db, device, path.slice('/api/device-agent/ai/'.length), body, now)
  if (path.startsWith('/api/device-agent/browser/'))
    return browserHandoff({ db, device, now, method, path, body, getAccount })
  if (method === 'POST' && path === '/api/device-agent/heartbeat') {
    const platform = ['windows', 'darwin', 'linux'].includes(body?.platform) ? body.platform : 'other'
    const version =
      typeof body?.openClawVersion === 'string' &&
      /^[0-9][A-Za-z0-9.+_-]{0,80}$/.test(body.openClawVersion)
        ? body.openClawVersion
        : ''
    db.prepare('UPDATE agent_devices SET last_seen=?,platform=?,openclaw_version=? WHERE id=?').run(
      now,
      platform,
      version,
      device.id,
    )
    return ok({ serverTime: iso(now), pollAfterMs: 25_000 })
  }
  if (
    method === 'GET' &&
    (path === '/api/device-agent/jobs' || /^\/api\/device-agent\/jobs\/[a-zA-Z0-9-]{1,128}$/.test(path))
  ) {
    const detail = path !== '/api/device-agent/jobs'
    const fields = detail ? ',j.body AS text,j.mediaUrl' : ''
    const filters = [device.workspace_id, now, device.id, device.account_ids]
    if (detail) filters.push(path.split('/').pop())
    const jobs = db
      .prepare(
        `SELECT j.id, a.name AS accountName, j.platform, j.format,j.title,j.scheduledAt ${fields}
      FROM delivery_jobs j JOIN accounts a ON a.id=j.accountId AND a.workspace_id=j.workspaceId
      WHERE j.workspaceId=? AND j.status='awaiting_manual' AND j.scheduledAt<=?
        AND NOT EXISTS(SELECT 1 FROM browser_handoffs h WHERE h.wid=j.workspaceId AND h.job=j.id AND h.device<>?)
        AND j.accountId IN (SELECT value FROM json_each(?)) ${detail ? 'AND j.id=?' : ''}
      ORDER BY j.scheduledAt, j.id LIMIT 100`,
      )
      .all(...filters)
      .map((j) => ({ ...j, scheduledAt: iso(j.scheduledAt) }))
    if (detail) return jobs.length ? ok(jobs[0]) : fail(404, 'Không tìm thấy bài cho máy này.')
    return ok({ jobs })
  }
  return fail(404, 'Không tìm thấy thao tác cho máy.')
}

export function deviceRoute(args) {
  const { db, method, path, body = {}, user, origin } = args
  const now = Date.now()
  if (path.startsWith('/api/device-agent/')) return agentRoute(args, now)
  if (path !== '/api/devices' && !path.startsWith('/api/devices/')) return null
  if (!user?.id || !user.workspaceId) return fail(401, 'Cần đăng nhập để quản lý máy.')
  const scope = [user.workspaceId, user.id]
  if (method === 'GET' && path === '/api/devices') {
    const rows = db
      .prepare(
        `SELECT * FROM agent_devices WHERE workspace_id=? AND owner_id=?
      AND (code_hash IS NULL OR expires_at>?) ORDER BY created_at DESC`,
      )
      .all(...scope, now)
    return ok({ devices: rows.map((d) => ({ ...view(d, now), aiWorker: agentStatus(db, d.id, now) })) })
  }
  if (!privileged(user.role)) return fail(403, 'Cần quyền quản trị để quản lý máy.')
  if (method === 'POST' && path === '/api/devices/pair') {
    const name = typeof body?.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > maxNameLength || /[\x00-\x1f\x7f]/.test(name))
      return fail(400, 'Tên máy cần từ 1 đến 80 ký tự.')
    const accountIds = validateAccountIds(db, body?.accountIds ?? [], user.workspaceId)
    if (!accountIds) return fail(400, 'Danh sách tài khoản không hợp lệ.')
    const root = installRoot(body?.installRoot)
    if (root === null)
      return fail(
        400,
        'Nhập đường dẫn tuyệt đối, ví dụ D:/Studio hoặc /Volumes/Data. Dùng chữ, số, dấu cách, chấm, gạch ngang hoặc gạch dưới.',
      )
    const base = safeOrigin(origin)
    if (!base) return fail(400, 'Cấu hình URL HTTPS của máy chủ trước khi ghép máy từ xa.')
    const code = randomBytes(codeBytes).toString('base64url')
    const id = randomUUID()
    const expiresAt = now + pairLifetime
    const scripts = commands(
      base,
      id,
      code,
      body?.installOpenClaw === true,
      body?.configureBrowser === true,
      root,
    )
    if (!scripts)
      return fail(503, 'Chưa có bộ cài agent. Trên máy chủ, chạy node agent/build.mjs rồi thử lại.')
    db.prepare('DELETE FROM agent_devices WHERE code_hash IS NOT NULL AND expires_at<=?').run(now)
    db.prepare(
      `INSERT INTO agent_devices(id,workspace_id,owner_id,name,code_hash,expires_at,created_at,account_ids,install_root)
      VALUES(?,?,?,?,?,?,?,?,?)`,
    ).run(id, ...scope, name, hash(code), expiresAt, now, JSON.stringify(accountIds), root)
    return ok({ id, code, expiresAt: iso(expiresAt), ...scripts }, 201)
  }
  const match = /^\/api\/devices\/([0-9a-f-]{36})$/.exec(path)
  if (!match) return fail(404, 'Không tìm thấy máy.')
  if (method === 'DELETE') {
    const removed = db
      .prepare('DELETE FROM agent_devices WHERE id=? AND workspace_id=? AND owner_id=?')
      .run(match[1], ...scope)
    if (removed.changes) forgetAgent(db, match[1])
    return removed.changes ? ok({ revoked: true }) : fail(404, 'Không tìm thấy máy.')
  }
  if (method === 'PATCH') {
    const ids = validateAccountIds(db, body?.accountIds, user.workspaceId)
    if (!ids) return fail(400, 'Danh sách tài khoản không hợp lệ.')
    const row = db
      .prepare(
        `UPDATE agent_devices SET account_ids=? WHERE id=? AND workspace_id=? AND owner_id=?
      RETURNING *`,
      )
      .get(JSON.stringify(ids), match[1], ...scope)
    return row ? ok(view(row, now)) : fail(404, 'Không tìm thấy máy.')
  }
  return fail(405, 'Thao tác không hỗ trợ.')
}
