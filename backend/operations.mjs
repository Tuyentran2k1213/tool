import { requireAdmin } from './auth.mjs'
import { digest, fail, str, tx } from './storage.mjs'
import { DELIVERY_STATE as S } from './providers/transport.mjs'

const PAGE_SIZE = 30
const HISTORY_SIZE = 60
const RETAIN_EVENTS = 120
const NOTE_MIN = 8
const NOTE_MAX = 500
const STATUSES = new Set(Object.values(S))
const receiptFields =
  'j.id,j.accountId,j.platform,j.format,j.mode,j.title,j.status,j.detail,j.remoteId,j.runs AS attempts,j.scheduledAt,j.nextAt,j.updatedAt,j.committed,j.createdAt'
const latestSequence =
  '(SELECT max(e.seq) FROM operation_events e WHERE e.jobId=j.id AND e.workspaceId=j.workspaceId)'

function installJournal(db) {
  // The first baseline is the last observed state. Earlier events cannot be reconstructed.
  tx(db, () => {
    const hasJournal = Boolean(
      db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='operation_events'").get(),
    )
    db.exec(`CREATE TABLE IF NOT EXISTS operation_events(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, workspaceId TEXT NOT NULL, jobId TEXT NOT NULL,
      at INTEGER NOT NULL, status TEXT NOT NULL, detail TEXT NOT NULL, kind TEXT NOT NULL,
      actorId TEXT, actorName TEXT
    );
    CREATE INDEX IF NOT EXISTS operation_by_job ON operation_events(workspaceId,jobId,seq DESC);
    CREATE INDEX IF NOT EXISTS jobs_ops_order ON delivery_jobs(workspaceId,createdAt DESC,id DESC);
    CREATE INDEX IF NOT EXISTS jobs_ops_status ON delivery_jobs(workspaceId,status,createdAt DESC,id DESC);
    CREATE INDEX IF NOT EXISTS jobs_ops_account ON delivery_jobs(workspaceId,accountId,createdAt DESC,id DESC);
    CREATE TRIGGER IF NOT EXISTS ops_created AFTER INSERT ON delivery_jobs BEGIN
      INSERT INTO operation_events(workspaceId,jobId,at,status,detail,kind)
      VALUES(NEW.workspaceId,NEW.id,NEW.createdAt,NEW.status,NEW.detail,'created');
    END;
    CREATE TRIGGER IF NOT EXISTS ops_changed AFTER UPDATE OF status ON delivery_jobs
    WHEN NEW.status<>OLD.status BEGIN
      INSERT INTO operation_events(workspaceId,jobId,at,status,detail,kind)
      VALUES(NEW.workspaceId,NEW.id,NEW.updatedAt,NEW.status,CASE WHEN NEW.status='sending' THEN '' ELSE NEW.detail END,'transition');
      DELETE FROM operation_events WHERE workspaceId=NEW.workspaceId AND jobId=NEW.id AND seq<=(
        SELECT seq FROM operation_events WHERE workspaceId=NEW.workspaceId AND jobId=NEW.id
        ORDER BY seq DESC LIMIT 1 OFFSET ${RETAIN_EVENTS});
    END;
    CREATE TRIGGER IF NOT EXISTS ops_removed AFTER DELETE ON delivery_jobs BEGIN
      DELETE FROM operation_events WHERE workspaceId=OLD.workspaceId AND jobId=OLD.id;
    END;`)
    if (!hasJournal)
      db.exec(`INSERT INTO operation_events(workspaceId,jobId,at,status,detail,kind)
      SELECT j.workspaceId,j.id,j.updatedAt,j.status,j.detail,'baseline' FROM delivery_jobs j
      WHERE NOT EXISTS(SELECT 1 FROM operation_events e WHERE e.workspaceId=j.workspaceId AND e.jobId=j.id)`)
  })
}

function parseCursor(value, scope) {
  if (!value) return null
  try {
    if (typeof value !== 'string' || value.length > 500 || !/^[\w-]+$/.test(value)) throw Error()
    const c = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    if (
      c.scope !== scope ||
      !Number.isSafeInteger(c.time) ||
      typeof c.id !== 'string' ||
      c.id.length > 128
    )
      throw Error()
    return c
  } catch {
    fail(400, 'Trang kết quả đã thay đổi. Hãy tải lại từ đầu.')
  }
}

export function createOperations(db, clock = Date.now) {
  installJournal(db)
  const find = db.prepare(
    `SELECT ${receiptFields},${latestSequence} AS revision FROM delivery_jobs j WHERE j.workspaceId=? AND j.id=?`,
  )
  const events = db.prepare(
    'SELECT seq,at,status,detail,kind,actorName FROM operation_events WHERE workspaceId=? AND jobId=? ORDER BY seq DESC LIMIT ?',
  )
  const annotate =
    db.prepare(`UPDATE operation_events SET actorId=?,actorName=?,kind=?,detail=COALESCE(?,detail)
    WHERE seq=(SELECT max(seq) FROM operation_events WHERE workspaceId=? AND jobId=?)`)
  function list(wid, query = {}) {
    const status = str(query.status, 'trạng thái', 32),
      account = str(query.accountId, 'tài khoản', 128)
    if (status && !STATUSES.has(status)) fail(400, 'Trạng thái không hợp lệ.')
    const scope = digest(JSON.stringify([wid, status, account])),
      cursor = parseCursor(query.cursor, scope)
    const where = ['j.workspaceId=?'],
      values = [wid]
    if (status) {
      where.push('j.status=?')
      values.push(status)
    }
    if (account) {
      where.push('j.accountId=?')
      values.push(account)
    }
    if (cursor) {
      where.push('(j.createdAt,j.id)<(?,?)')
      values.push(cursor.time, cursor.id)
    }
    const rows = db
      .prepare(
        `SELECT ${receiptFields},${latestSequence} AS revision FROM delivery_jobs j
      WHERE ${where.join(' AND ')} ORDER BY j.createdAt DESC,j.id DESC LIMIT ?`,
      )
      .all(...values, PAGE_SIZE + 1)
    const items = rows
        .slice(0, PAGE_SIZE)
        .map((row) => ({ ...row, committed: Boolean(row.committed) })),
      last = items.at(-1)
    const nextCursor =
      rows.length > PAGE_SIZE
        ? Buffer.from(JSON.stringify({ scope, time: last.createdAt, id: last.id })).toString(
            'base64url',
          )
        : null
    return { items, nextCursor }
  }
  function history(wid, id) {
    if (!find.get(wid, id)) fail(404, 'Lượt đăng không thuộc không gian làm việc này.')
    const rows = events.all(wid, id, HISTORY_SIZE + 1)
    return { events: rows.slice(0, HISTORY_SIZE), truncated: rows.length > HISTORY_SIZE }
  }
  function action(user, id, kind, perform, note = null) {
    return tx(db, () => {
      const result = perform()
      if (!annotate.run(user.id, user.name, kind, note, user.workspaceId, id).changes)
        throw Error('Missing delivery transition')
      return result
    })
  }
  function reconcile(user, body) {
    const wid = user.workspaceId,
      id = str(body.id, 'lượt đăng', 128, true)
    const published = body.decision === 'published'
    if (!published && body.decision !== 'not_published') fail(400, 'Chọn kết quả đối soát.')
    if (!published) requireAdmin(user)
    const note = str(body.note, 'ghi chú đối soát', NOTE_MAX, true)
    if (note.length < NOTE_MIN) fail(400, 'Ghi rõ kết quả đã kiểm tra, tối thiểu 8 ký tự.')
    const remoteId = str(body.remoteId, 'mã bài trên nền tảng', NOTE_MAX)
    const revision = body.expectedRevision
    if (!Number.isSafeInteger(revision) || revision < 1) fail(400, 'Thiếu phiên bản lượt đăng.')
    return action(
      user,
      id,
      published ? 'reconciled_published' : 'reconciled_absent',
      () => {
        const previous = find.get(wid, id)
        if (!previous) fail(404, 'Không tìm thấy lượt đăng.')
        if (previous.status !== S.review || previous.revision !== revision)
          fail(409, 'Lượt đăng đã thay đổi. Hãy xem lại trạng thái mới nhất.')
        db.prepare(
          `UPDATE delivery_jobs SET status=?,detail=?,remoteId=?,updatedAt=?,checkpoint='',committed=?,claim=NULL,leaseUntil=0
        WHERE workspaceId=? AND id=? AND status=?`,
        ).run(
          published ? S.published : S.failed,
          note,
          published ? remoteId : '',
          clock(),
          published ? 1 : 0,
          wid,
          id,
          S.review,
        )
        return { id, status: published ? S.published : S.failed }
      },
      note,
    )
  }
  return { list, history, action, reconcile }
}
