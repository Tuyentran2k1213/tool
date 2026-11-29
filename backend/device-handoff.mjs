import { digest, tx } from './storage.mjs'

export function initHandoffs(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS browser_handoffs(
    wid TEXT,account TEXT,format TEXT,post_key TEXT,job TEXT,device TEXT,opened_at INTEGER,
    PRIMARY KEY(wid,account,format,post_key))`)
}
const missing = { status: 404, data: { error: 'Không tìm thấy bài hoặc tài khoản được giao.' } }
const stale = {
  status: 409,
  data: { error: 'Đích đăng hoặc cấu hình tài khoản đã đổi. Kiểm tra lại lịch.' },
}
const ok = (data) => ({ status: 200, data })
const postKey =
  "CASE WHEN length(j.idempotencyKey)>33 AND substr(j.idempotencyKey,33,1)=':' THEN substr(j.idempotencyKey,1,32) ELSE j.idempotencyKey END"
const eligible =
  "j.workspaceId=? AND j.mode='manual' AND j.status='awaiting_manual' AND j.scheduledAt<=? AND j.accountId IN (SELECT value FROM json_each(?))"
export function browserHandoff({ db, device, now, method, path, body, getAccount }) {
  const root = '/api/device-agent/browser/',
    wid = device.workspace_id,
    ids = JSON.parse(device.account_ids)
  const account = (id) => {
    if (!ids.includes(id)) return null
    const a = getAccount(wid, id)
    if (!a || !a.url || !a.bindingKey) return null
    return {
      id: a.id,
      name: a.name,
      platform: a.platform,
      url: a.url,
      key: digest(JSON.stringify([a.id, a.platform, a.url, a.bindingKey])),
    }
  }
  if (method === 'GET' && path === root + 'accounts')
    return ok({ accounts: ids.map(account).filter(Boolean) })
  const match = /^\/api\/device-agent\/browser\/(jobs|item|open)\/([a-zA-Z0-9-]{1,128})$/.exec(path)
  if (!match) return missing
  const [, action, id] = match,
    scope = [wid, now, device.account_ids]
  if (method === 'GET' && action === 'jobs') {
    const a = account(id)
    if (!a) return missing
    const jobs = db
      .prepare(
        `SELECT j.id FROM delivery_jobs j WHERE ${eligible} AND j.accountId=? AND j.handoffUrl=? AND j.bindingKey=?
      AND NOT EXISTS(SELECT 1 FROM browser_handoffs h WHERE h.wid=j.workspaceId AND h.account=j.accountId AND h.format=j.format AND h.post_key=${postKey})
      ORDER BY j.scheduledAt,j.id LIMIT 20`,
      )
      .all(...scope, id, a.url, getAccount(wid, id).bindingKey)
    return ok({ account: a, jobs })
  }
  if (!((action === 'item' && method === 'GET') || (action === 'open' && method === 'POST')))
    return missing
  return tx(db, () => {
    const job = db
      .prepare(
        `SELECT j.id,j.workspaceId,j.accountId,j.platform,j.format,j.body text,j.title,j.mediaUrl,j.replyTo,j.bindingKey,j.handoffUrl,${postKey} postKey
      FROM delivery_jobs j WHERE ${eligible} AND j.id=?`,
      )
      .get(...scope, id)
    if (!job) return missing
    const a = account(job.accountId)
    if (
      !a ||
      a.platform !== job.platform ||
      a.url !== job.handoffUrl ||
      getAccount(wid, a.id).bindingKey !== job.bindingKey
    )
      return stale
    if (action === 'item') {
      const prior = db
        .prepare(
          'SELECT device FROM browser_handoffs WHERE wid=? AND account=? AND format=? AND post_key=?',
        )
        .get(wid, a.id, job.format, job.postKey)
      if (prior && prior.device !== device.id) return missing
      return ok({
        id,
        workspaceId: wid,
        account: a,
        format: job.format,
        text: job.text,
        title: job.title,
        mediaUrl: job.mediaUrl,
        replyTo: job.replyTo,
      })
    }
    if (body.accountId !== a.id || body.key !== a.key) return stale
    const claimed = db
      .prepare('INSERT OR IGNORE INTO browser_handoffs VALUES(?,?,?,?,?,?,?)')
      .run(wid, a.id, job.format, job.postKey, id, device.id, now)
    if (claimed.changes === 1)
      db.prepare('UPDATE delivery_jobs SET detail=?,updatedAt=? WHERE id=? AND workspaceId=?').run(
        'Đã dành bài cho máy ' + device.name + '. Kiểm tra trên máy này trước khi đăng hoặc gửi lại.',
        now,
        id,
        wid,
      )
    return ok({ open: claimed.changes === 1 })
  })
}
