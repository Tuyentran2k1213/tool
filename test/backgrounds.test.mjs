import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBackgroundLibrary, withBackgroundCredit } from '../backend/automation/backgrounds.mjs'

test('background rotation persists per recipe and workspace, includes each member once and preserves retries', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-backgrounds-'))
  const db = new DatabaseSync(join(root, 'studio.sqlite'))
  t.after(async () => {
    db.close()
    await rm(root, { recursive: true, force: true })
  })
  const pack = join(root, 'reel-backgrounds')
  await mkdir(pack)
  const ids = ['park-a', 'park-b', 'park-c', 'waves']
  const rows = ids.map((id, i) => ({
    id,
    group: i === 3 ? 'nature' : 'parkour',
    label: id,
    author: 'Example',
    source: 'https://example.org/source',
    license: i === 3 ? 'CC0 1.0' : 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    size: 3,
    duration: 14,
  }))
  await Promise.all(ids.map((id) => writeFile(join(pack, id + '.mp4'), '123')))
  await writeFile(
    join(pack, 'catalog.json'),
    JSON.stringify([...rows, null, { ...rows[0], id: '../private' }, { ...rows[0], id: 'missing' }]),
  )
  let lib = createBackgroundLibrary(db, root)
  assert.equal(lib.list.length, 4)
  assert.throws(() => lib.file('../private'))
  assert.throws(() => lib.validate({ backgroundMode: 'shuffle', backgroundGroup: 'missing' }))
  const options = { backgroundMode: 'shuffle', backgroundGroup: 'parkour' }
  const draw = (item) => lib.pick('workspace', 'recipe', String(item), options)
  const first = draw(0)
  assert.deepEqual(draw(0), first)
  const round = [first.id, draw(1).id]
  lib = createBackgroundLibrary(db, root)
  round.push(draw(2).id)
  assert.deepEqual(new Set(round), new Set(ids.slice(0, 3)))
  const second = [draw(3).id, draw(4).id, draw(5).id]
  assert.notEqual(round.at(-1), second[0])
  assert.deepEqual(new Set(second), new Set(round))
  assert.equal(draw(0).id, first.id)
  for (const [wid, rid] of [
    ['workspace', 'another'],
    ['other', 'recipe'],
  ]) {
    const independent = ids.slice(0, 3).map((item) => lib.pick(wid, rid, item, options).id)
    assert.deepEqual(new Set(independent), new Set(round))
  }
  assert.ok(first.credit.includes('https://example.org/source'))
  assert.equal(
    withBackgroundCredit(withBackgroundCredit('caption', first.credit), first.credit),
    'caption\n\n' + first.credit,
  )
  const seq = {
    backgroundMode: 'sequence',
    backgroundGroup: 'parkour',
    backgroundPlaylist: ['park-c', 'park-a'],
  }
  const next = (item) => lib.pick('workspace', 'ordered', item, seq).id
  assert.equal(next('one'), 'park-c')
  lib = createBackgroundLibrary(db, root)
  assert.equal(next('one'), 'park-c')
  assert.equal(next('two'), 'park-a')
  assert.equal(next('three'), 'park-c')
  assert.throws(() => lib.validate({ ...seq, backgroundPlaylist: ['waves'] }))
  assert.deepEqual(
    new Set(
      ['a', 'b'].map(
        (k) => lib.pick('workspace', 'shuffled-list', k, { ...seq, backgroundMode: 'shuffle' }).id,
      ),
    ),
    new Set(seq.backgroundPlaylist),
  )
  const fixed = lib.pick('workspace', 'recipe', '0', {
    backgroundMode: 'fixed',
    backgroundPreset: 'waves',
  })
  assert.equal(fixed.id, 'waves')
  assert.equal(fixed.credit, '')
})
