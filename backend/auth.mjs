import { vi } from './i18n/vi.mjs'
import { TIME, LIMIT } from './policy.mjs'
import { id, token, digest, equal, str, fail, passwordHash, verifyPassword, tx } from './storage.mjs'

const DAY = 86_400_000
const SESSION_DAYS = 7
const INVITE_DAYS = 2
const EDIT_ROLES = new Set(['admin', 'editor'])
const DUMMY_HASH = '2994a27f8f6bacd85eea4d07f20d7bbb.' + '00'.repeat(32)
export function requireAdmin(user) {
  if (!user || !['admin', 'owner'].includes(user.role)) fail(403, vi.adminRequired)
}
function emailOf(input) {
  const email = str(input, 'email', LIMIT.emailLength, true).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, vi.invalidEmail)
  return email
}
export function createAuth(db, secret, origin) {
  const createGroup = (uid, name) => {
    const wid = id()
    db.prepare('INSERT INTO workspaces VALUES(?,?)').run(wid, str(name, vi.workspaceName, 100, true))
    db.prepare("INSERT INTO members VALUES(?,?,'owner')").run(wid, uid)
    return wid
  }
  const memberships = (uid) =>
    db
      .prepare(
        'SELECT w.id,w.name,m.role FROM workspaces w JOIN members m ON m.workspace_id=w.id WHERE m.user_id=? ORDER BY w.name',
      )
      .all(uid)
  function issue(uid, wid, res) {
    const raw = token()
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(
      digest(raw),
      uid,
      wid,
      Date.now() + SESSION_DAYS * DAY,
    )
    cookie(res, raw, (SESSION_DAYS * DAY) / TIME.second)
  }
  function cookie(res, value, seconds) {
    res.setHeader(
      'Set-Cookie',
      'kenh_session=' +
        value +
        '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
        seconds +
        (origin.startsWith('https:') ? '; Secure' : ''),
    )
  }
  function session(req) {
    const raw = /(?:^|;\s*)kenh_session=([\w-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1]
    if (!raw) return null
    return db
      .prepare(
        `SELECT u.id,u.email,u.name,m.role,s.workspace_id workspaceId,s.hash sessionHash FROM sessions s JOIN users u ON u.id=s.user_id JOIN members m ON m.user_id=u.id AND m.workspace_id=s.workspace_id WHERE s.hash=? AND s.expires>?`,
      )
      .get(digest(raw), Date.now())
  }
  const isNew = () => !db.prepare('SELECT 1 FROM users LIMIT 1').get()
  const info = (user) => {
    const workspaces = user ? memberships(user.id) : []
    return {
      user: user ? { id: user.id, email: user.email, name: user.name, role: user.role } : null,
      bootstrap: isNew(),
      workspace: workspaces.find((w) => w.id === user?.workspaceId) || null,
      workspaces,
    }
  }
  const inviteOf = (value) => {
    const row = db
      .prepare('SELECT * FROM invites WHERE hash=? AND expires>?')
      .get(digest(str(value, vi.inviteCode, 128, true)), Date.now())
    if (!row) fail(400, vi.inviteExpired)
    return row
  }
  function addMember(inv, uid) {
    db.prepare('INSERT OR IGNORE INTO members VALUES(?,?,?)').run(inv.workspace_id, uid, inv.role)
    db.prepare('DELETE FROM invites WHERE hash=?').run(inv.hash)
  }
  async function route(path, body, user, res) {
    if (path === '/api/bootstrap') {
      if (!isNew() || !equal(str(body.secret, vi.bootstrapCode, LIMIT.passwordLength, true), secret))
        fail(403, vi.bootstrapRejected)
      const hash = await passwordHash(body.password),
        uid = id(),
        email = emailOf(body.email)
      return tx(db, () => {
        if (!isNew()) fail(409, vi.alreadyBootstrapped)
        db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(
          uid,
          str(body.name, vi.name, 100, true),
          email,
          hash,
        )
        issue(uid, createGroup(uid, body.workspaceName || 'Studio'), res)
        return { ok: true }
      })
    }
    if (path === '/api/login') {
      const row = db.prepare('SELECT * FROM users WHERE email=?').get(emailOf(body.email))
      const valid = await verifyPassword(body.password, row?.password || DUMMY_HASH)
      if (!row || !valid) fail(401, vi.invalidLogin)
      const group = memberships(row.id)[0]
      if (!group) fail(403, vi.workspaceMissing)
      issue(row.id, group.id, res)
      return { ok: true }
    }
    if (path === '/api/register') {
      const invite = inviteOf(body.token),
        hash = await passwordHash(body.password),
        uid = id()
      return tx(db, () => {
        inviteOf(body.token)
        if (db.prepare('SELECT id FROM users WHERE email=?').get(invite.email))
          fail(409, vi.emailRegistered)
        db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(
          uid,
          str(body.name, vi.name, 100, true),
          invite.email,
          hash,
        )
        addMember(invite, uid)
        issue(uid, invite.workspace_id, res)
        return { ok: true }
      })
    }
    if (!user) fail(401, vi.signInRequired)
    if (path === '/api/logout') {
      db.prepare('DELETE FROM sessions WHERE hash=?').run(user.sessionHash)
      cookie(res, '', 0)
      return { ok: true }
    }
    if (path === '/api/invites/accept') {
      return tx(db, () => {
        const inv = inviteOf(body.token)
        if (inv.email !== user.email) fail(403, vi.inviteWrongEmail)
        addMember(inv, user.id)
        db.prepare('UPDATE sessions SET workspace_id=? WHERE hash=?').run(
          inv.workspace_id,
          user.sessionHash,
        )
        return { ok: true }
      })
    }
    if (path === '/api/workspaces')
      return tx(db, () => {
        const wid = createGroup(user.id, body.name)
        db.prepare('UPDATE sessions SET workspace_id=? WHERE hash=?').run(wid, user.sessionHash)
        return { id: wid }
      })
    if (path === '/api/workspace/select') {
      if (!memberships(user.id).some((w) => w.id === body.id)) fail(403, vi.noMembership)
      db.prepare('UPDATE sessions SET workspace_id=? WHERE hash=?').run(body.id, user.sessionHash)
      return { ok: true }
    }
    if (path === '/api/members') {
      requireAdmin(user)
      const email = emailOf(body.email),
        role = body.role || 'editor',
        code = token(),
        expires = Date.now() + INVITE_DAYS * DAY
      if (!EDIT_ROLES.has(role)) fail(400, vi.invalidRole)
      if (
        db
          .prepare(
            'SELECT 1 FROM members m JOIN users u ON m.user_id=u.id WHERE m.workspace_id=? AND u.email=?',
          )
          .get(user.workspaceId, email)
      )
        fail(409, vi.memberExists)
      db.prepare('INSERT OR REPLACE INTO invites VALUES(?,?,?,?,?)').run(
        digest(code),
        user.workspaceId,
        email,
        role,
        expires,
      )
      return { token: code, expiresAt: new Date(expires).toISOString() }
    }
    if (path === '/api/members/remove') {
      requireAdmin(user)
      const row = db
        .prepare('SELECT role FROM members WHERE workspace_id=? AND user_id=?')
        .get(user.workspaceId, str(body.id, vi.member, 64, true))
      if (!row || row.role === 'owner' || (row.role === 'admin' && user.role !== 'owner'))
        fail(403, vi.removeMemberDenied)
      db.prepare('DELETE FROM members WHERE workspace_id=? AND user_id=?').run(
        user.workspaceId,
        body.id,
      )
      return { ok: true }
    }
    return null
  }
  return { session, info, route }
}
