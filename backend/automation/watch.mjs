import { fail, id, tx, str } from '../storage.mjs'
import { TIME, LIMIT } from '../policy.mjs'
import { POLICY, integer } from './model.mjs'
import { providerCatalog } from '../sources/index.mjs'

const PREVIEW_LENGTH = 600
const DEFAULT_MINUTES = 5,
  MAX_SOURCES = 32,
  LANES = 3,
  MAX_VISIBLE = 100,
  WINDOW_DAYS = 7,
  MIN_WAKE = 10 * TIME.second,
  MAX_DELAY_MINUTES = 60
export function createWatch({ db, repo, clock, acquire, signal, onNew }) {
  db.exec(`CREATE TABLE IF NOT EXISTS watch_config(wid TEXT PRIMARY KEY,minutes INTEGER,rev INTEGER);
 CREATE TABLE IF NOT EXISTS watch_sources(wid TEXT,sid TEXT,sourceKey TEXT,since INTEGER,nextAt INTEGER,attemptAt INTEGER DEFAULT 0,checkedAt INTEGER DEFAULT 0,pushAt INTEGER DEFAULT 0,status TEXT DEFAULT 'waiting',detail TEXT DEFAULT '',claim TEXT DEFAULT '',lease INTEGER DEFAULT 0,PRIMARY KEY(wid,sid));
 CREATE INDEX IF NOT EXISTS watch_due ON watch_sources(nextAt);
 CREATE TABLE IF NOT EXISTS watch_inbox(wid TEXT,sid TEXT,sourceKey TEXT,externalId TEXT,sourceName TEXT,title TEXT,body TEXT,url TEXT,publishedAt INTEGER,foundAt INTEGER,PRIMARY KEY(wid,sourceKey,externalId));
 CREATE INDEX IF NOT EXISTS watch_inbox_recent ON watch_inbox(wid,foundAt);
 CREATE INDEX IF NOT EXISTS watch_inbox_ttl ON watch_inbox(publishedAt);`)
  const config = (wid) =>
    db.prepare('SELECT minutes,rev FROM watch_config WHERE wid=?').get(wid) || {
      minutes: DEFAULT_MINUTES,
      rev: 0,
    }
  const supported = providerCatalog
    .filter((p) => p.ranking.includes('latest') && p.id !== 'douyin_items')
    .map((p) => p.id)
  function state(wid) {
    return {
      ...config(wid),
      supported,
      sources: db
        .prepare(
          'SELECT sid,checkedAt,pushAt,nextAt,status,detail FROM watch_sources WHERE wid=? ORDER BY sid',
        )
        .all(wid),
      items: db
        .prepare(
          'SELECT sid,externalId,sourceName,title,body,url,publishedAt,foundAt FROM watch_inbox WHERE wid=? ORDER BY foundAt DESC,publishedAt DESC,externalId DESC LIMIT ?',
        )
        .all(wid, MAX_VISIBLE),
    }
  }
  function save(wid, b) {
    if (!Array.isArray(b.sourceIds) || b.sourceIds.length > MAX_SOURCES)
      fail(400, 'Chọn tối đa 32 nguồn.')
    const ids = new Set(b.sourceIds.map((s) => str(s, 'nguồn', 64, true)))
    const minutes = integer(b.minutes, DEFAULT_MINUTES, 1, MAX_DELAY_MINUTES, 'chu kỳ theo dõi')
    return tx(db, () => {
      const old = config(wid)
      if (old.rev !== b.rev) fail(409, 'Danh sách đã thay đổi. Tải lại trước khi lưu.')
      for (const sid of ids) {
        const s = repo.source(wid, sid)
        if (!supported.includes(s.type)) fail(400, 'Nguồn cần hỗ trợ đọc bài theo thời gian.')
        db.prepare(
          'INSERT OR IGNORE INTO watch_sources(wid,sid,sourceKey,since,nextAt) VALUES(?,?,?,?,?)',
        ).run(wid, sid, repo.sourceKey(s), clock(), clock())
      }
      for (const sub of db.prepare('SELECT sid FROM watch_sources WHERE wid=?').all(wid))
        if (!ids.has(sub.sid))
          db.prepare('DELETE FROM watch_sources WHERE wid=? AND sid=?').run(wid, sub.sid)
      if (old.minutes !== minutes)
        db.prepare("UPDATE watch_sources SET nextAt=min(nextAt,?) WHERE wid=? AND status<>'error'").run(
          clock() + minutes * TIME.minute,
          wid,
        )
      db.prepare('INSERT OR REPLACE INTO watch_config VALUES(?,?,?)').run(wid, minutes, old.rev + 1)
      return { ok: true }
    })
  }
  function resetSource(wid, sid) {
    const s = repo.source(wid, sid),
      key = repo.sourceKey(s)
    db.prepare(
      "UPDATE watch_sources SET nextAt=?,status='waiting',detail='',claim='',lease=0 WHERE wid=? AND sid=? AND sourceKey=?",
    ).run(clock(), wid, sid, key)
    db.prepare(
      "UPDATE watch_sources SET sourceKey=?,since=?,nextAt=?,attemptAt=0,checkedAt=0,pushAt=0,status='waiting',detail='',claim='',lease=0 WHERE wid=? AND sid=? AND sourceKey<>?",
    ).run(key, clock(), clock(), wid, sid, key)
  }
  function wake(wid, type, locators) {
    const matched = db
      .prepare(
        'SELECT w.sid,s.locator FROM watch_sources w JOIN auto_sources s ON s.id=w.sid AND s.wid=w.wid WHERE w.wid=? AND s.type=?',
      )
      .all(wid, type)
    const now = clock(),
      normalize = (s) => s.replace(/^@/, '').toLowerCase()
    const names = new Set(locators.map(normalize))
    for (const row of matched)
      if (names.has(normalize(row.locator)))
        db.prepare(
          "UPDATE watch_sources SET pushAt=?,nextAt=CASE WHEN status='error' THEN nextAt ELSE min(nextAt,max(?,attemptAt+?)) END WHERE wid=? AND sid=?",
        ).run(now, now, MIN_WAKE, wid, row.sid)
  }
  function ingest(job, s, rows) {
    const { wid, sid } = job
    const now = clock(),
      fresh = []
    for (const row of rows) {
      const at = Date.parse(row.publishedAt)
      if (
        !Number.isFinite(at) ||
        at < Math.max(job.since, now - WINDOW_DAYS * TIME.day) ||
        at > now ||
        !row.externalId
      )
        continue
      const ins = db
        .prepare('INSERT OR IGNORE INTO watch_inbox VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(
          wid,
          sid,
          job.sourceKey,
          row.externalId,
          s.name,
          row.title,
          (row.body || '').slice(0, PREVIEW_LENGTH),
          row.url || '',
          at,
          now,
        )
      if (ins.changes) fresh.push(row)
    }
    if (fresh.length) onNew(wid, s, fresh)
    return fresh
  }
  function xEvents(wid, events) {
    const sources = db
      .prepare(
        "SELECT w.*,s.locator FROM watch_sources w JOIN auto_sources s ON s.wid=w.wid AND s.id=w.sid WHERE w.wid=? AND s.type='x_account'",
      )
      .all(wid)
    tx(db, () => {
      for (const job of sources) {
        const rows = events
          .filter((e) =>
            job.locator.startsWith('id:')
              ? job.locator === 'id:' + e.authorId
              : e.username && job.locator.replace(/^@/, '').toLowerCase() === e.username.toLowerCase(),
          )
          .map((e) => ({
            externalId: e.postId,
            title: (e.text || 'Bài mới trên X').slice(0, LIMIT.titleLength),
            body: (e.text || '').slice(0, LIMIT.bodyLength),
            url: e.url,
            publishedAt: e.createdAt,
          }))
        if (!rows.length) continue
        ingest(job, repo.source(wid, job.sid), rows)
        db.prepare('UPDATE watch_sources SET pushAt=? WHERE wid=? AND sid=?').run(clock(), wid, job.sid)
      }
    })
  }
  const claim = () =>
    db
      .prepare(
        "UPDATE watch_sources SET claim=?,lease=?,attemptAt=?,nextAt=?,status='checking' WHERE rowid=(SELECT rowid FROM watch_sources WHERE nextAt<=? AND lease<=? ORDER BY nextAt,rowid LIMIT 1) RETURNING *",
      )
      .get(id(), clock() + POLICY.lease, clock(), clock() + POLICY.lease, clock(), clock())
  async function read(job) {
    const { wid, sid } = job
    try {
      const s = repo.source(wid, sid),
        source = repo.describe(s)
      source.settings = { ...source.settings, order: 'latest' }
      const rows = await acquire(source, repo.secrets(s), signal)
      signal.throwIfAborted()
      tx(db, () => {
        const current = db
          .prepare('SELECT * FROM watch_sources WHERE wid=? AND sid=? AND claim=?')
          .get(wid, sid, job.claim)
        if (!current || repo.source(wid, sid).rev !== s.rev || job.sourceKey !== repo.sourceKey(s))
          return
        const now = clock(),
          fresh = ingest(job, s, rows)
        const next =
          current.pushAt > job.attemptAt
            ? Math.max(now, job.attemptAt + MIN_WAKE)
            : now + config(wid).minutes * TIME.minute
        db.prepare(
          "UPDATE watch_sources SET checkedAt=?,nextAt=?,status='ok',detail=?,claim='',lease=0 WHERE wid=? AND sid=? AND claim=?",
        ).run(
          now,
          next,
          'Đã đọc ' + rows.length + ' mục, có ' + fresh.length + ' bài mới.',
          wid,
          sid,
          job.claim,
        )
      })
    } catch (e) {
      db.prepare(
        "UPDATE watch_sources SET nextAt=?,status='error',detail=?,claim='',lease=0 WHERE wid=? AND sid=? AND claim=?",
      ).run(
        clock() + Math.max(POLICY.errorBackoff, config(wid).minutes * TIME.minute),
        e.publicMessage || 'Chưa đọc được nguồn. Kiểm tra quyền và hạn mức.',
        wid,
        sid,
        job.claim,
      )
    }
  }
  let active = null,
    lastSweep = -Infinity
  function tick() {
    if (active || signal.aborted) return active
    if (clock() - lastSweep >= TIME.day) {
      db.prepare('DELETE FROM watch_inbox WHERE publishedAt<?').run(clock() - WINDOW_DAYS * TIME.day)
      lastSweep = clock()
    }
    const jobs = []
    for (let i = 0; i < LANES; i++) {
      const job = claim()
      if (!job) break
      jobs.push(read(job))
    }
    if (jobs.length)
      active = Promise.all(jobs).finally(() => {
        active = null
      })
    return active
  }
  return { save, state, wake, xEvents, tick, resetSource, close: () => active }
}
