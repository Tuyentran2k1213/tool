import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  readdir,
  rm,
  unlink,
  symlink,
  stat,
  rename,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { createApp } from '../backend/app.mjs'
import { createDelivery } from '../backend/delivery.mjs'
import { openStore } from '../backend/storage.mjs'
import { createBackup, restoreBackup, verifyBackup } from '../scripts/backup.mjs'

const secret = 'integration-test-only-'.repeat(3),
  id = 'ab'.repeat(16),
  owner = 'owner',
  secretValue = 'platform-key-fixture'
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'kenh-studio-backup-test-'))
  let running
  t.after(async () => {
    try {
      await running?.close()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  const data = join(root, 'live'),
    backup = join(root, 'snapshot'),
    restore = join(root, 'restored')
  const { app } = createApp({ dir: data, secret, origin: 'http://127.0.0.1:4317', scheduler: false })
  running = app
  await app.listen({ port: 0, host: '127.0.0.1' })

  const store = openStore(join(data, 'studio.sqlite'), secret)
  try {
    store.db.prepare('INSERT INTO workspaces VALUES(?,?)').run(owner, 'Test')
    store.db
      .prepare('INSERT INTO configs VALUES(?,?,?)')
      .run(owner, 'x', store.seal({ clientSecret: secretValue }, 'config:' + owner + ':x'))
    store.db
      .prepare('INSERT INTO posts VALUES(?,?,?,?,?,?,?,?,?)')
      .run(
        'j',
        owner,
        'planned',
        'clip',
        '2030-01-01T00:00:00Z',
        new Date().toISOString(),
        '',
        '[]',
        null,
      )
    const delivery = createDelivery({
      db: store.db,
      getAccount: () => ({ id: 'page', platform: 'facebook_group' }),
    })
    delivery.enqueue({
      workspaceId: owner,
      accountId: 'page',
      format: 'text',
      mode: 'manual',
      body: 'clip',
      scheduledAt: '2030-01-01T00:00:00Z',
      idempotencyKey: 'j:0',
    })
    const content = Buffer.from('example video bytes')
    await writeFile(join(data, 'media', id), content)
    store.db
      .prepare('INSERT INTO media VALUES(?,?,?,?,?)')
      .run(id, owner, 'example.mp4', 'video/mp4', content.length)
    await writeFile(join(data, 'media', 'upload-in-progress'), 'ignore this')
    await writeFile(join(data, '.env'), 'APP_SECRET=' + secret)
  } finally {
    store.db.close()
  }
  return { root, data, backup, restore, app }
}
test('running server snapshot, restore encrypted config, scheduled draft and immutable media', async (t) => {
  const f = await fixture(t)
  const written = await createBackup(f.data, f.backup)
  assert.equal(written.media, 1)
  assert.equal((await verifyBackup(f.backup)).media, 1)
  assert.deepEqual((await readdir(f.backup)).sort(), ['manifest.json', 'media', 'studio.sqlite'])
  assert.deepEqual(await readdir(join(f.backup, 'media')), [id])
  const health = await f.app.inject({ url: '/health', headers: { host: '127.0.0.1:4317' } })
  assert.equal(health.statusCode, 200)
  const snapshot = await readFile(join(f.backup, 'studio.sqlite'))
  assert.equal(snapshot.includes(Buffer.from(secret)), false)
  assert.equal(snapshot.includes(Buffer.from(secretValue)), false)
  await restoreBackup(f.backup, f.restore)
  assert.equal(await readFile(join(f.restore, 'media', id), 'utf8'), 'example video bytes')
  const restored = openStore(join(f.restore, 'studio.sqlite'), secret)
  try {
    const enc = restored.db.prepare('SELECT encrypted FROM configs').get().encrypted
    assert.deepEqual(restored.unseal(enc, 'config:' + owner + ':x'), { clientSecret: secretValue })
    assert.equal(
      restored.db.prepare('SELECT scheduled_at FROM posts').get().scheduled_at,
      '2030-01-01T00:00:00Z',
    )
    assert.equal(
      restored.db.prepare("SELECT status FROM delivery_jobs WHERE idempotencyKey='j:0'").get().status,
      'scheduled',
    )
  } finally {
    restored.db.close()
  }
})
test('existing empty or occupied directories are never overwritten; nesting is rejected', async (t) => {
  const f = await fixture(t)
  await createBackup(f.data, f.backup)
  await mkdir(f.restore)
  await assert.rejects(restoreBackup(f.backup, f.restore), { code: 'EEXIST' })
  await writeFile(join(f.restore, 'keep'), 'saved')
  await assert.rejects(restoreBackup(f.backup, f.restore), { code: 'EEXIST' })
  await assert.rejects(createBackup(f.data, f.backup), { code: 'EEXIST' })
  assert.equal(await readFile(join(f.restore, 'keep'), 'utf8'), 'saved')
  await assert.rejects(restoreBackup(f.backup, join(f.backup, 'copy')))
})
test('altered or missing media fails verification and partial restore is removed', async (t) => {
  const f = await fixture(t)
  await createBackup(f.data, f.backup)
  const media = join(f.backup, 'media', id)
  const bytes = await readFile(media)
  bytes[0] ^= 1
  await writeFile(media, bytes)
  await assert.rejects(verifyBackup(f.backup), /SHA-256/)
  await assert.rejects(restoreBackup(f.backup, f.restore), /SHA-256/)
  await assert.rejects(stat(f.restore), { code: 'ENOENT' })
  await unlink(media)
  await assert.rejects(verifyBackup(f.backup))
  await unlink(join(f.data, 'media', id))
  await assert.rejects(createBackup(f.data, f.restore))
  await assert.rejects(stat(f.restore), { code: 'ENOENT' })
})
test('manifest path traversal, tampered inventory and a linked directory are rejected', async (t) => {
  const f = await fixture(t)
  await createBackup(f.data, f.backup)
  const filename = join(f.backup, 'manifest.json'),
    original = await readFile(filename, 'utf8')
  const record = JSON.parse(original)
  record.media[0].id = '../.env'
  await writeFile(filename, JSON.stringify(record))
  await assert.rejects(restoreBackup(f.backup, f.restore), /ID media/)
  await assert.rejects(stat(f.restore), { code: 'ENOENT' })
  const valid = JSON.parse(original),
    snapFile = join(f.backup, 'studio.sqlite')
  const db = new DatabaseSync(snapFile)
  try {
    db.exec("UPDATE media SET id='../outside'")
  } finally {
    db.close()
  }
  const bytes = await readFile(snapFile)
  valid.database.sha256 = createHash('sha256').update(bytes).digest('hex')
  valid.database.size = bytes.length
  await writeFile(filename, JSON.stringify(valid))
  await assert.rejects(verifyBackup(f.backup), /media/)
  const media = join(f.data, 'media')
  await rename(media, join(f.root, 'external-media'))
  await symlink(
    join(f.root, 'external-media'),
    media,
    process.platform === 'win32' ? 'junction' : 'dir',
  )
  await assert.rejects(createBackup(f.data, f.restore), /thư mục thật/)
})
