import { shuffle } from './rotation.mjs'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fail, tx } from '../storage.mjs'

const validId = /^[a-z][a-z0-9-]{0,63}$/
const anyGroup = 'all'
const directory = 'reel-backgrounds'
const maxPresets = 500

function readPack(root) {
  const pack = join(root, directory)
  let rows
  try {
    rows = JSON.parse(readFileSync(join(pack, 'catalog.json'), 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return []
    throw err
  }
  if (!Array.isArray(rows) || rows.length > maxPresets) return []
  const seen = new Set()
  return rows.flatMap((row) => {
    if (!row || typeof row !== 'object') return []
    const { id, group, label, source, author, license, licenseUrl, size, duration } = row
    if (
      ![id, group].every((key) => typeof key === 'string' && validId.test(key)) ||
      seen.has(id) ||
      group === anyGroup ||
      ![label, author, license].every((s) => typeof s === 'string' && s.trim()) ||
      ![source, licenseUrl].every((s) => typeof s === 'string' && /^https:\/\//.test(s)) ||
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      !Number.isFinite(duration) ||
      duration <= 0
    )
      return []
    const filename = join(pack, id + '.mp4')
    const file = lstatSync(filename, { throwIfNoEntry: false })
    if (!file?.isFile() || file.size !== size) return []
    seen.add(id)
    return [{ id, group, label, source, author, license, licenseUrl, duration, size, filename }]
  })
}
export function withBackgroundCredit(body, credit) {
  if (!credit || body.split('\n').includes(credit)) return body
  return body.trimEnd() + '\n\n' + credit
}
export function createBackgroundLibrary(db, root) {
  const entries = readPack(root)
  const files = new Map(entries.map((row) => [row.id, row]))
  const list = entries.map(({ filename: _path, size: _size, ...row }) => row)
  db.exec(`CREATE TABLE IF NOT EXISTS reel_background_decks (
    wid TEXT NOT NULL, recipeId TEXT NOT NULL, bucket TEXT NOT NULL, members TEXT NOT NULL,
    remaining TEXT NOT NULL, lastId TEXT NOT NULL, PRIMARY KEY(wid,recipeId,bucket));
    CREATE TABLE IF NOT EXISTS reel_background_picks (
    wid TEXT NOT NULL, recipeId TEXT NOT NULL, itemId TEXT NOT NULL, bucket TEXT NOT NULL,
    presetId TEXT NOT NULL, PRIMARY KEY(wid,recipeId,itemId));`)
  function candidates(options) {
    if (options.backgroundMode === 'fixed') {
      const preset = files.get(options.backgroundPreset)
      return preset ? [preset] : []
    }
    const group = entries.filter(
      (e) => options.backgroundGroup === anyGroup || e.group === options.backgroundGroup,
    )
    if (!options.backgroundPlaylist) return group
    const members = new Map(group.map((entry) => [entry.id, entry]))
    return options.backgroundPlaylist.map((id) => {
      const entry = members.get(id)
      if (!entry) fail(400, 'Có video đã rời kho hoặc nằm ngoài nhóm nền đã chọn.')
      return entry
    })
  }
  function validate(options) {
    const pool = candidates(options)
    if (!pool.length)
      fail(400, 'Kho nền chưa có mẫu phù hợp. Hãy chọn nhóm khác hoặc tải nền từ máy.')
    return pool
  }
  function pick(wid, recipeId, itemId, options) {
    const pool = validate(options)
    const fixed = options.backgroundMode === 'fixed'
    const group = options.backgroundGroup
    const bucket = fixed
      ? 'fixed:' + options.backgroundPreset
      : options.backgroundMode === 'shuffle' && !options.backgroundPlaylist
        ? group
        : JSON.stringify([options.backgroundMode, group, options.backgroundPlaylist || []])
    const row = tx(db, () => {
      const old = db
        .prepare(
          'SELECT bucket,presetId FROM reel_background_picks WHERE wid=? AND recipeId=? AND itemId=?',
        )
        .get(wid, recipeId, itemId)
      if (old?.bucket === bucket && pool.some((entry) => entry.id === old.presetId)) return files.get(old.presetId)
      let chosen
      if (fixed) chosen = files.get(options.backgroundPreset)
      else {
        const ids = pool.map((v) => v.id)
        if (!options.backgroundPlaylist) ids.sort()
        const members = JSON.stringify(ids)
        const deck = db
          .prepare('SELECT * FROM reel_background_decks WHERE wid=? AND recipeId=? AND bucket=?')
          .get(wid, recipeId, bucket)
        let remaining = deck?.members === members ? JSON.parse(deck.remaining) : []
        if (!remaining.length)
          remaining =
            options.backgroundMode === 'sequence' ? [...ids].reverse() : shuffle(ids, deck?.lastId)
        const presetId = remaining.pop()
        db.prepare('INSERT OR REPLACE INTO reel_background_decks VALUES(?,?,?,?,?,?)').run(
          wid,
          recipeId,
          bucket,
          members,
          JSON.stringify(remaining),
          presetId,
        )
        chosen = files.get(presetId)
      }
      db.prepare('INSERT OR REPLACE INTO reel_background_picks VALUES(?,?,?,?,?)').run(
        wid,
        recipeId,
        itemId,
        bucket,
        chosen.id,
      )
      return chosen
    })
    const credit = row.license.startsWith('CC0')
      ? ''
      : 'Nền: ' +
        row.author +
        ' · ' +
        row.source +
        ' · ' +
        row.license +
        ' ' +
        row.licenseUrl +
        ' · trích đoạn, biên tập.'
    return { filename: row.filename, credit, id: row.id, label: row.label }
  }
  function file(id, poster = false) {
    const f = files.get(id)
    if (!f) fail(404, 'Không tìm thấy video nền.')
    if (poster) {
      const filename = join(root, directory, id + '.jpg')
      const info = lstatSync(filename, { throwIfNoEntry: false })
      if (!info?.isFile()) fail(404, 'Không tìm thấy ảnh mẫu.')
      return { filename, size: info.size, mime: 'image/jpeg' }
    }
    return { filename: f.filename, size: f.size, mime: 'video/mp4' }
  }
  return { list, validate, pick, file }
}
