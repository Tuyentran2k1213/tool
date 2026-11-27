import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createIntake } from '../backend/intake.mjs'
import { createPosts } from '../backend/posts.mjs'
import { openStore } from '../backend/storage.mjs'

function setup(t) {
  const { db } = openStore(':memory:', 'a'.repeat(32))
  t.after(() => db.close())
  const posts = createPosts(db, { platforms: () => [] }, { list: () => [] }, {})
  const intake = createIntake(db, posts)
  const user = { id: 'u1', workspaceId: 'one' }
  const call = (body, u = user) => intake.route('/api/intake', body, u)
  return { db, posts, intake, call, user }
}

test('CSV quoted values, CRLF, immutable import receipt and editable drafts', (t) => {
  const { db, posts, call, user } = setup(t)
  const input = {
    action: 'import',
    format: 'csv',
    content:
      '\uFEFFtitle,body,sourceUrl\r\n"Bài 1","Dòng 1, có phẩy\r\nDòng ""hai""",https://example.org/\r\nBài 2,Nội dung,\r\n',
    clientRequestId: 'import-1',
  }
  const result = call(input)
  assert.equal(result.count, 2)
  assert.equal(result.replayed, false)
  assert.deepEqual(call(input), { ...result, replayed: true })
  assert.equal(db.prepare('SELECT count(*) AS n FROM posts').get().n, 2)
  const first = posts.list('one').find((p) => p.id === result.ids[0])
  assert.equal(first.body, 'Dòng 1, có phẩy\nDòng "hai"')
  assert.equal(first.sourceUrl, 'https://example.org/')
  assert.deepEqual(first.targets, [])
  posts.route('/api/posts', { id: first.id, title: 'Đã sửa', body: first.body, targets: [] }, user)
  assert.equal(posts.list('one').find((p) => p.id === first.id).title, 'Đã sửa')
  assert.throws(() => call({ ...input, content: 'title,body\nKhác,X' }), { status: 409 })
})

test('entire batch rolls back on validation and storage errors; content dedup by workspace', (t) => {
  const { db, posts, call } = setup(t)
  const bad = [
    { title: 'OK', body: 'a' },
    { title: 'Empty URL', body: 'b', sourceUrl: 'ftp://example.org' },
  ]
  assert.throws(() => call({ action: 'import', format: 'json', content: JSON.stringify(bad) }), {
    status: 400,
  })
  assert.deepEqual(posts.list('one'), [])
  db.exec(
    "CREATE TRIGGER reject_second BEFORE INSERT ON posts WHEN NEW.title='Hold' BEGIN SELECT RAISE(ABORT,'fixture'); END",
  )
  assert.throws(() => call({ action: 'import', format: 'text', content: 'OK\nfirst\n\nHold\nsecond' }))
  assert.deepEqual(posts.list('one'), [])
  const input = { action: 'import', format: 'text', content: 'Đầu tuần\nLời chào\n\nCuối tuần' }
  const result = call(input)
  assert.equal(call({ ...input, content: input.content.replaceAll('\n', '\r\n') }).replayed, true)
  assert.equal(call(input, { id: 'u2', workspaceId: 'two' }).replayed, false)
  assert.equal(result.count, 2)
  for (const csv of ['title,body\nabc,"x', 'title,title\nx,y', 'title,body\nonly']) {
    assert.throws(() => call({ action: 'import', format: 'csv', content: csv }), { status: 400 })
  }
  assert.throws(
    () => call({ action: 'import', format: 'json', content: '[{"title":"bad","targets":[]}]' }),
    { status: 400 },
  )
})

test('scheduled import advances atomically, catches up offline and can cancel pending rows', (t) => {
  const { db, posts, call, intake } = setup(t)
  const starts = Date.now() + 60000
  const input = {
    action: 'source',
    name: 'Lịch tháng',
    format: 'json',
    startsAt: new Date(starts).toISOString(),
    intervalDays: 1,
    content: '[{"title":"Một"},{"title":"Hai"},{"title":"Ba"}]',
  }
  const source = call(input)
  assert.equal(call(input).id, source.id)
  assert.equal(intake.tick(starts - 1), 0)
  assert.equal(intake.tick(starts), 1)
  assert.equal(intake.tick(starts), 0)
  const restored = createIntake(db, posts)
  assert.equal(restored.tick(starts + 3 * 86_400_000), 2)
  assert.equal(posts.list('one').length, 3)
  assert.equal(call({ action: 'list' }).sources[0].status, 'completed')
  const pending = call({ ...input, name: 'Huỷ' })
  assert.deepEqual(call({ action: 'list' }, { id: 'u2', workspaceId: 'two' }), { sources: [] })
  assert.throws(() => call({ action: 'cancel', id: pending.id }, { id: 'u2', workspaceId: 'two' }), {
    status: 409,
  })
  call({ action: 'cancel', id: pending.id })
  assert.equal(intake.tick(starts + 5 * 86_400_000), 0)
  assert.equal(posts.list('one').length, 3)
})
