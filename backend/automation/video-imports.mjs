import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { digest, fail, id, str } from '../storage.mjs'
import { LIMIT, TIME } from '../policy.mjs'
import { defaultHeight, heights, inspectVideo } from '../media-pipeline.mjs'
import { parsePostLink } from '../sources/conversation-links.mjs'
import { publisherUrl } from '../sources/network.mjs'

const GLOBAL_JOBS = 2,
  HISTORY = 30
export function createVideoImports({ db, media, deps, signal, clock }) {
  db.exec(`CREATE TABLE IF NOT EXISTS video_imports (
    id TEXT PRIMARY KEY,wid TEXT NOT NULL,sourceKey TEXT NOT NULL,kind TEXT NOT NULL,
    title TEXT NOT NULL,status TEXT NOT NULL,detail TEXT NOT NULL,mediaId TEXT,
    createdAt INTEGER NOT NULL,UNIQUE(wid,sourceKey));
    UPDATE video_imports SET status='failed',detail='Máy chủ đã khởi động lại. Có thể tải lại.' WHERE status='running';`)
  const active = new Map()
  function list(wid) {
    return db
      .prepare(
        'SELECT id,kind,title,status,detail,mediaId,createdAt FROM video_imports WHERE wid=? ORDER BY createdAt DESC LIMIT ?',
      )
      .all(wid, HISTORY)
  }
  async function perform(wid, job, kind, locator, height) {
    const dir = await mkdtemp(join(tmpdir(), 'kenh-import-'))
    try {
      let asset
      if (kind === 'youtube') asset = await deps.downloadYouTube({ id: locator, height, dir, signal })
      else {
        const filename = join(dir, 'source.mp4')
        await deps.downloadPublisherMedia({
          url: locator,
          expectedMime: 'video/mp4',
          allowedHosts: [new URL(locator).hostname],
          destination: filename,
          maxBytes: LIMIT.mediaFileBytes,
          signal,
        })
        const details = await inspectVideo(filename, signal)

        asset = {
          filename,
          title: 'Video ' + new URL(locator).hostname,
          width: details.width,
          height: details.height,
          duration: details.duration,
        }
      }
      signal.throwIfAborted()
      const title = String(asset.title || 'Video')
        .trim()
        .slice(0, LIMIT.titleLength)
      await media.importFile(wid, asset.filename, 'video-' + job + '.mp4', 'video/mp4', (mid) => {
        db.prepare(
          "UPDATE video_imports SET status='ready',title=?,detail=?,mediaId=? WHERE id=? AND wid=?",
        ).run(
          title,
          Math.round(asset.duration) + ' s · ' + asset.width + ' × ' + asset.height,
          mid,
          job,
          wid,
        )
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  function start(wid, b) {
    if (b.rightsConfirmed !== true) fail(400, 'Xác nhận quyền tải và sử dụng video.')
    if (!['youtube', 'mp4'].includes(b.kind)) fail(400, 'Chọn nguồn video được hỗ trợ.')
    const raw = str(b.url, 'liên kết video', LIMIT.urlLength, true)
    const locator = b.kind === 'youtube' ? parsePostLink(raw, 'youtube').id : publisherUrl(raw).href
    const height = b.kind === 'youtube' ? (b.height ?? defaultHeight) : 0
    if (b.kind === 'youtube' && !heights.includes(height)) fail(400, 'Độ phân giải không hợp lệ.')
    const key = digest(JSON.stringify([b.kind, locator, height]))
    const old = db.prepare('SELECT * FROM video_imports WHERE wid=? AND sourceKey=?').get(wid, key)
    if (old?.status === 'running' || (old?.status === 'ready' && media.get(wid, old.mediaId))) {
      db.prepare('UPDATE video_imports SET createdAt=? WHERE id=?').run(clock(), old.id)
      return { id: old.id }
    }
    if (active.has(wid) || active.size >= GLOBAL_JOBS)
      fail(429, 'Đang có lượt tải. Hãy đợi đến khi hoàn tất.')
    if (old && clock() - old.createdAt < TIME.minute / 2)
      fail(429, 'Chờ 30 giây trước khi thử lại video này.')
    const job = old?.id || id()
    db.prepare("INSERT OR REPLACE INTO video_imports VALUES(?,?,?,?,?,'running','',NULL,?)").run(
      job,
      wid,
      key,
      b.kind,
      b.kind === 'youtube' ? locator : new URL(locator).hostname,
      clock(),
    )
    const task = perform(wid, job, b.kind, locator, height)
      .catch((e) => {
        db.prepare(
          "UPDATE video_imports SET status='failed',detail=? WHERE id=? AND status='running'",
        ).run(
          e.publicMessage || (e.status && e.status < 500 ? e.message : 'Tải video chưa hoàn tất.'),
          job,
        )
      })
      .finally(() => active.delete(wid))
    active.set(wid, task)
    return { id: job }
  }
  return { list, start, close: () => Promise.all([...active.values()]) }
}
