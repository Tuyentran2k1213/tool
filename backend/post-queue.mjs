import { requireAdmin } from './auth.mjs'
import { TIME } from './policy.mjs'
import { fail, tx } from './storage.mjs'
import { dayKey } from './automation/model.mjs'

const WEEK = 7,
  MAX_TIMES = 8,
  MAX_BATCH = 30,
  HORIZON_DAYS = 366
const clockTime = /^([01]\d|2[0-3]):[0-5]\d$/

function distinct(values, max, valid, error) {
  if (!Array.isArray(values) || !values.length || values.length > max || !values.every(valid))
    fail(400, error)
  return [...new Set(values)]
}
export function createPostQueue(db, posts, clock) {
  db.exec(`CREATE TABLE IF NOT EXISTS account_post_slots(
    account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    spec TEXT NOT NULL, revision INTEGER NOT NULL)`)
  function settings(wid, aid) {
    if (typeof aid !== 'string') fail(400, 'Chọn tài khoản đăng.')
    const row = db
      .prepare(
        `SELECT s.spec,s.revision FROM accounts a LEFT JOIN account_post_slots s
      ON s.account_id=a.id WHERE a.workspace_id=? AND a.id=?`,
      )
      .get(wid, aid)
    if (!row) fail(404, 'Không tìm thấy tài khoản trong không gian này.')
    return row.spec
      ? { ...JSON.parse(row.spec), revision: row.revision }
      : { days: [], times: [], revision: 0 }
  }
  function openings(wid, aid, spec, count) {
    if (!spec.revision) return []
    const now = clock(),
      localDate = dayKey(now),
      start = Date.parse(localDate + 'T00:00:00+07:00'),
      weekday = new Date(localDate + 'T00:00:00Z').getUTCDay()
    const busy = new Set(
      db
        .prepare(
          `SELECT scheduledAt FROM delivery_jobs WHERE workspaceId=?
      AND accountId=? AND status!='cancelled' AND scheduledAt BETWEEN ? AND ?`,
        )
        .all(wid, aid, now, start + HORIZON_DAYS * TIME.day)
        .map((j) => Math.floor(j.scheduledAt / TIME.minute)),
    )
    const offsets = spec.times.map((t) => Date.parse('1970-01-01T' + t + ':00Z'))
    const slots = []
    for (let day = 0; day < HORIZON_DAYS; day++) {
      if (!spec.days.includes((weekday + day) % WEEK)) continue
      for (const offset of offsets) {
        const at = start + day * TIME.day + offset
        if (at <= now || busy.has(Math.floor(at / TIME.minute))) continue
        slots.push(new Date(at).toISOString())
        if (slots.length === count) return slots
      }
    }
    return slots
  }
  function view(wid, aid) {
    const spec = settings(wid, aid)
    return { ...spec, next: openings(wid, aid, spec, 1)[0] || null }
  }
  function configure(user, body) {
    requireAdmin(user)
    return tx(db, () => {
      const spec = settings(user.workspaceId, body.accountId)
      if (spec.revision !== body.revision) fail(409, 'Lịch đã thay đổi. Hãy tải lại khung giờ.')
      const days = distinct(
          body.days,
          WEEK,
          (v) => Number.isInteger(v) && v >= 0 && v < WEEK,
          'Chọn ngày đăng trong tuần.',
        ).sort(),
        times = distinct(
          body.times,
          MAX_TIMES,
          (v) => typeof v === 'string' && clockTime.test(v),
          'Chọn từ 1 đến 8 giờ đăng theo dạng HH:mm.',
        ).sort()
      db.prepare('INSERT OR REPLACE INTO account_post_slots VALUES(?,?,?)').run(
        body.accountId,
        JSON.stringify({ days, times }),
        spec.revision + 1,
      )
      return view(user.workspaceId, body.accountId)
    })
  }
  function schedule(user, body) {
    const wid = user.workspaceId,
      aid = body.accountId
    return tx(db, () => {
      const spec = settings(wid, aid)
      if (!spec.revision || spec.revision !== body.revision)
        fail(409, 'Hãy tải lại và kiểm tra khung giờ trước khi xếp bài.')
      const ids = distinct(
        body.ids,
        MAX_BATCH,
        (v) => typeof v === 'string' && v.length > 0,
        'Chọn từ 1 đến 30 bản nháp.',
      )
      const slots = openings(wid, aid, spec, ids.length)
      if (slots.length !== ids.length) fail(409, 'Không đủ giờ trống trong một năm tới.')
      const read = db.prepare(
        'SELECT title,body,source_url sourceUrl,targets,scheduled_at scheduledAt FROM posts WHERE workspace_id=? AND id=?',
      )
      return {
        entries: ids.map((id, index) => {
          const draft = read.get(wid, id)
          if (!draft) fail(404, 'Không tìm thấy bản nháp.')
          const targets = JSON.parse(draft.targets)
          if (draft.scheduledAt || targets.length !== 1 || targets[0].accountId !== aid)
            fail(409, 'Chỉ xếp bản nháp có đúng một đích là tài khoản đã chọn.')
          const scheduledAt = slots[index]
          posts.route(
            '/api/posts',
            {
              ...draft,
              id,
              scheduledAt,
              targets: [{ ...targets[0], body: targets[0].overrideBody ?? targets[0].body }],
            },
            user,
          )
          return { id, scheduledAt }
        }),
      }
    })
  }
  function nextAvailable(wid, accountId) {
    const { next } = view(wid, accountId)
    if (!next) {
      const account = db
        .prepare('SELECT name FROM accounts WHERE workspace_id=? AND id=?')
        .get(wid, accountId)
      const error = new Error(
        'Mở Kho bài viết → Hàng chờ theo tài khoản và thêm giờ trống cho ' + account.name + '.',
      )
      throw Object.assign(error, { status: 409, code: 'NO_ACCOUNT_SLOT' })
    }
    return next
  }
  return { view, configure, schedule, nextAvailable }
}
