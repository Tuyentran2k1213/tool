import { createHash } from 'node:crypto'
import { constants, createWriteStream } from 'node:fs'
import {
  chmod,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rmdir,
  unlink,
} from 'node:fs/promises'
import path from 'node:path'
import { Transform, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { DatabaseSync } from 'node:sqlite'

const DB_NAME = 'studio.sqlite'
const MANIFEST = 'manifest.json'
const SCHEMA = 'kenh-studio-backup/v1'
const mediaId = /^[a-f0-9]{32}$/
const sha256 = /^[a-f0-9]{64}$/
const manifestMax = 32 * 1024 * 1024

function requireValue(condition, message) {
  if (!condition) throw Error(message)
}
async function directory(p) {
  requireValue(typeof p === 'string' && p.trim(), 'Cần chỉ định thư mục.')
  const raw = path.resolve(p)
  const info = await lstat(raw)
  requireValue(info.isDirectory() && !info.isSymbolicLink(), 'Đường dẫn phải là thư mục thật.')
  return realpath(raw)
}
function overlaps(a, b) {
  const rel = path.relative(a, b)
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))
}
async function outputPath(source, input) {
  requireValue(typeof input === 'string' && input.trim(), 'Cần --out cho thư mục mới.')
  const absolute = path.resolve(input)
  requireValue(absolute !== path.parse(absolute).root, 'Chọn thư mục con làm đích.')
  const parent = await directory(path.dirname(absolute))
  const dest = path.join(parent, path.basename(absolute))
  requireValue(
    !overlaps(source, dest) && !overlaps(dest, source),
    'Thư mục nguồn và đích phải tách biệt.',
  )
  return dest
}

// Only remove paths explicitly created by this run. Never recursively delete a
// destination or remove a pre-existing directory, including on a failed copy.
async function withOutput(dest, action) {
  await mkdir(dest, { mode: 0o700 })
  const files = [],
    dirs = [dest]
  const made = { file: (p) => files.push(p), dir: (p) => dirs.push(p) }
  try {
    return await action(made)
  } catch (error) {
    for (const p of files.reverse()) await unlink(p).catch(() => {})
    for (const d of dirs.reverse()) await rmdir(d).catch(() => {})
    throw error
  }
}
async function plainFile(filename) {
  const lst = await lstat(filename)
  requireValue(lst.isFile() && !lst.isSymbolicLink(), 'Phát hiện file ngoài định dạng cho phép.')
  return lst
}
async function transfer(source, destination, made) {
  const before = await plainFile(source)
  const handle = await open(source, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  let bytes = 0
  const hash = createHash('sha256')
  try {
    const current = await handle.stat()
    requireValue(
      current.isFile() && current.dev === before.dev && current.ino === before.ino,
      'Nguồn đã thay đổi khi đang đọc.',
    )
    const meter = new Transform({
      transform(chunk, _enc, done) {
        bytes += chunk.length
        hash.update(chunk)
        done(null, chunk)
      },
    })
    let sink
    if (destination) {
      const out = await open(destination, 'wx', 0o600)
      made.file(destination)
      sink = createWriteStream(destination, { fd: out.fd, autoClose: false })
      try {
        await pipeline(handle.createReadStream({ autoClose: false }), meter, sink)
        await out.sync()
      } finally {
        await out.close()
      }
    } else {
      sink = new Writable({
        write(_chunk, _enc, done) {
          done()
        },
      })
      await pipeline(handle.createReadStream({ autoClose: false }), meter, sink)
    }
    const final = await handle.stat()
    requireValue(
      bytes === current.size && current.size === final.size && current.mtimeMs === final.mtimeMs,
      'Kích thước hoặc nội dung nguồn thay đổi khi sao chép.',
    )
    return { size: bytes, sha256: hash.digest('hex') }
  } finally {
    await handle.close()
  }
}
function same(actual, expected, label) {
  requireValue(
    actual.size === expected.size && actual.sha256 === expected.sha256,
    'Sai kích thước hoặc SHA-256: ' + label,
  )
}
function snapshotInventory(filename, normalize = false) {
  const db = new DatabaseSync(filename, { readOnly: !normalize, allowExtension: false })
  try {
    db.exec('PRAGMA trusted_schema=OFF')
    if (normalize) db.exec('PRAGMA journal_mode=DELETE')
    const results = db.prepare('PRAGMA integrity_check').all()
    requireValue(
      results.length === 1 && results[0].integrity_check === 'ok',
      'Kiểm tra toàn vẹn SQLite thất bại.',
    )
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_schema WHERE type='table'")
        .all()
        .map((r) => r.name),
    )
    requireValue(
      ['metadata', 'users', 'posts', 'accounts', 'media'].every((k) => tables.has(k)),
      'Không đúng cấu trúc cơ sở dữ liệu Kênh Studio.',
    )
    const info = db.prepare("SELECT k FROM metadata WHERE k IN ('salt','key-check')").all()
    requireValue(info.length === 2, 'Thiếu thông tin nhận dạng khóa mã hóa.')
    const rows = db.prepare('SELECT id,size FROM media ORDER BY id').all()
    for (const r of rows)
      requireValue(
        typeof r.id === 'string' && mediaId.test(r.id) && Number.isSafeInteger(r.size) && r.size >= 0,
        'Kho media trong snapshot không hợp lệ.',
      )
    return rows
  } finally {
    db.close()
  }
}
async function getManifest(dir) {
  const info = await plainFile(path.join(dir, MANIFEST))
  requireValue(info.size <= manifestMax, 'Manifest quá lớn.')
  let object
  try {
    object = JSON.parse(await readFile(path.join(dir, MANIFEST), 'utf8'))
  } catch {
    throw Error('Không đọc được manifest JSON.')
  }
  const validFile = (r) =>
    r &&
    Number.isSafeInteger(r.size) &&
    r.size >= 0 &&
    typeof r.sha256 === 'string' &&
    sha256.test(r.sha256)
  requireValue(
    object?.schema === SCHEMA &&
      object.algorithm === 'sha256' &&
      object.database?.name === DB_NAME &&
      validFile(object.database) &&
      Array.isArray(object.media),
    'Manifest không đúng định dạng.',
  )
  const ids = new Set()
  for (const m of object.media) {
    requireValue(
      validFile(m) && typeof m.id === 'string' && mediaId.test(m.id) && !ids.has(m.id),
      'Manifest chứa ID media không hợp lệ hoặc bị lặp.',
    )
    ids.add(m.id)
  }
  return object
}
async function inspect(dir, copyTo, made) {
  const rootEntries = await readdir(dir)
  requireValue(
    rootEntries.length === 3 && rootEntries.every((n) => [DB_NAME, MANIFEST, 'media'].includes(n)),
    'Bộ sao lưu chứa file ngoài danh mục.',
  )
  const manifest = await getManifest(dir)
  const database = path.join(dir, DB_NAME)
  const dbTemp = copyTo ? path.join(copyTo, '.database.partial') : null
  same(await transfer(database, dbTemp, made), manifest.database, DB_NAME)
  const rows = snapshotInventory(dbTemp || database)
  const index = new Map(manifest.media.map((r) => [r.id, r]))
  requireValue(rows.length === index.size, 'Danh sách media chưa khớp giữa snapshot và manifest.')
  const media = await directory(path.join(dir, 'media'))
  const mediaEntries = await readdir(media)
  requireValue(
    mediaEntries.length === index.size && mediaEntries.every((n) => index.has(n)),
    'File media thiếu hoặc ngoài danh mục.',
  )
  if (copyTo) {
    const destMedia = path.join(copyTo, 'media')
    await mkdir(destMedia, { mode: 0o700 })
    made.dir(destMedia)
  }
  for (const r of rows) {
    const expected = index.get(r.id)
    requireValue(expected && expected.size === r.size, 'Metadata media không khớp snapshot.')
    same(
      await transfer(path.join(media, r.id), copyTo ? path.join(copyTo, 'media', r.id) : null, made),
      expected,
      r.id,
    )
  }
  if (copyTo) {
    // The database becomes available only after all the media is ready. The
    // destination was exclusively created above and is private to this run.
    const final = path.join(copyTo, DB_NAME)
    await publishExclusive(dbTemp, final, made)
  }
  return { media: rows.length, databaseBytes: manifest.database.size }
}
async function publishExclusive(staging, final, made) {
  // Reserve the final path with exclusive creation first. Rename replaces only
  // our own empty reservation in the private destination.
  const file = await open(final, 'wx', 0o600)
  made.file(final)
  await file.close()
  await rename(staging, final)
}
export async function createBackup(dataDir, outDir) {
  const src = await directory(dataDir),
    dest = await outputPath(src, outDir)
  const sourceDb = path.join(src, DB_NAME)
  await plainFile(sourceDb)
  const media = await directory(path.join(src, 'media'))
  return withOutput(dest, async (made) => {
    const snapshot = path.join(dest, DB_NAME)
    // Reserve the output ourselves; SQLite VACUUM INTO accepts an empty file.
    const reserved = await open(snapshot, 'wx', 0o600)
    made.file(snapshot)
    await reserved.close()
    const db = new DatabaseSync(sourceDb, { readOnly: true, allowExtension: false })
    try {
      db.exec('PRAGMA trusted_schema=OFF;PRAGMA busy_timeout=5000')
      db.prepare('VACUUM INTO ?').run(snapshot)
    } finally {
      db.close()
    }
    const records = snapshotInventory(snapshot, true)
    await chmod(snapshot, 0o600)
    const dbInfo = await transfer(snapshot, null, null)
    const target = path.join(dest, 'media')
    await mkdir(target, { mode: 0o700 })
    made.dir(target)
    const files = []
    for (const row of records) {
      const info = await transfer(path.join(media, row.id), path.join(target, row.id), made)
      requireValue(info.size === row.size, 'Thiếu dữ liệu media so với snapshot: ' + row.id)
      files.push({ id: row.id, ...info })
    }
    const object = {
      schema: SCHEMA,
      createdAt: new Date().toISOString(),
      algorithm: 'sha256',
      database: { name: DB_NAME, ...dbInfo },
      media: files,
    }
    const staging = path.join(dest, '.manifest.partial')
    const payload = JSON.stringify(object, null, 2) + '\n'
    requireValue(
      Buffer.byteLength(payload) <= manifestMax,
      'Số lượng media vượt kích thước manifest hỗ trợ.',
    )
    const manifestFile = await open(staging, 'wx', 0o600)
    made.file(staging)
    try {
      await manifestFile.writeFile(payload, 'utf8')
      await manifestFile.sync()
    } finally {
      await manifestFile.close()
    }
    await publishExclusive(staging, path.join(dest, MANIFEST), made)
    return { directory: dest, media: files.length, databaseBytes: dbInfo.size }
  })
}
export async function verifyBackup(backupDir) {
  return inspect(await directory(backupDir))
}
export async function restoreBackup(backupDir, outDir) {
  const src = await directory(backupDir),
    dest = await outputPath(src, outDir)
  return withOutput(dest, async (made) => ({ directory: dest, ...(await inspect(src, dest, made)) }))
}
async function main(argv) {
  const [command, ...flags] = argv
  const { values } = parseArgs({
    args: flags,
    options: { data: { type: 'string' }, out: { type: 'string' }, backup: { type: 'string' } },
    strict: true,
  })
  if (command === 'create' && values.data && values.out) return createBackup(values.data, values.out)
  if (command === 'verify' && values.backup) return verifyBackup(values.backup)
  if (command === 'restore' && values.backup && values.out)
    return restoreBackup(values.backup, values.out)
  throw Error(
    'Dùng create --data DIR --out NEW_DIR, verify --backup DIR, hoặc restore --backup DIR --out NEW_DIR.',
  )
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2))
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
