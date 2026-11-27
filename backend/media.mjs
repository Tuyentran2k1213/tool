import { vi } from './i18n/vi.mjs'
import { LIMIT } from './policy.mjs'
import { createWriteStream, mkdirSync, createReadStream, existsSync, unlinkSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { join } from 'node:path'
import { stat } from 'node:fs/promises'
import { id, fail, str, tx } from './storage.mjs'
const FILE_LIMIT = LIMIT.mediaFileBytes,
  SPACE_LIMIT = LIMIT.mediaWorkspaceBytes
const TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'image/png',
  'image/jpeg',
  'image/webp',
  'audio/mpeg',
  'audio/wav',
  'audio/flac',
  'audio/ogg',
  'audio/mp4',
  'audio/webm',
  'application/x-subrip',
  'application/pdf',
])
export function createMedia(db, dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  db.exec(
    'CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,workspace_id TEXT,name TEXT,mime TEXT,size INTEGER)',
  )
  const reserved = new Map()
  const get = (wid, mid) => {
    const item = db
      .prepare('SELECT id,name,mime,size FROM media WHERE workspace_id=? AND id=?')
      .get(wid, mid)
    return item ? { ...item, filename: join(dir, item.id) } : null
  }
  async function upload(wid, req, stage) {
    const size = Number(req.headers['content-length']),
      mime = req.headers['content-type']?.split(';')[0]
    if (!Number.isSafeInteger(size) || size <= 0 || size > FILE_LIMIT) fail(413, vi.uploadSize)
    if (!TYPES.has(mime)) fail(415, vi.unsupportedFile)
    const used = db
      .prepare('SELECT COALESCE(SUM(size),0) total FROM media WHERE workspace_id=?')
      .get(wid).total
    if (used + size + (reserved.get(wid) || 0) > SPACE_LIMIT) fail(413, vi.workspaceFull)
    let name
    try {
      name = str(decodeURIComponent(req.headers['x-filename'] || 'media'), vi.file, 200, true)
    } catch {
      fail(400, vi.invalidFilename)
    }
    const mid = id(),
      filename = join(dir, mid)
    reserved.set(wid, (reserved.get(wid) || 0) + size)
    try {
      let received = 0
      const meter = new Transform({
        transform(chunk, encoding, callback) {
          received += chunk.length
          callback(received > size ? Error('Size mismatch') : null, chunk)
        },
      })
      await pipeline(req, meter, createWriteStream(filename, { flags: 'wx', mode: 0o600 }))
      if (received !== size) fail(400, vi.incompleteUpload)
      tx(db, () => {
        db.prepare('INSERT INTO media VALUES(?,?,?,?,?)').run(mid, wid, name, mime, size)
        stage?.(mid)
      })
      return { id: mid, url: 'local:' + mid, name, mime, size }
    } catch (e) {
      if (existsSync(filename)) unlinkSync(filename)
      throw e
    } finally {
      reserved.set(wid, (reserved.get(wid) || 0) - size)
    }
  }
  function download(wid, mid, res) {
    const m = get(wid, mid)
    if (!m || !existsSync(m.filename)) fail(404, vi.fileMissing)
    res.writeHead(200, {
      'Content-Type': m.mime,
      'Content-Length': m.size,
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(m.name),
      'Cache-Control': 'private, no-store',
    })
    createReadStream(m.filename)
      .on('error', () => res.destroy())
      .pipe(res)
  }
  async function importFile(wid, filename, name, mime, stage) {
    const { size } = await stat(filename)
    const stream = createReadStream(filename)
    stream.headers = {
      'content-length': size,
      'content-type': mime,
      'x-filename': encodeURIComponent(name),
    }
    try {
      return await upload(wid, stream, stage)
    } finally {
      stream.destroy()
    }
  }
  function discard(wid, mid) {
    const row = get(wid, mid)
    if (row) {
      if (existsSync(row.filename)) unlinkSync(row.filename)
      db.prepare('DELETE FROM media WHERE workspace_id=? AND id=?').run(wid, mid)
    }
  }
  return { get, upload, download, importFile, discard }
}
