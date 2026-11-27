import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createDelivery } from '../backend/delivery.mjs'
import { catalog } from '../backend/catalog.mjs'

const START = Date.UTC(2026, 10, 28)
const response = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers })
function harness(t, { platform = 'x', config = {}, secrets = { accessToken: 'test' }, run } = {}) {
  let now = START
  const calls = []
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const deps = {
    db,
    getAccount: (w, id) =>
      w === 'one' && id === 'acct'
        ? { id, bindingKey: 'stable-test-account', platform, config, secrets }
        : null,
    clock: () => now,
    fetchImpl: async (url, opts) => {
      calls.push([url, opts])
      return run?.(url, opts, calls.length) || response({ data: { id: 'rid' } })
    },
  }
  const delivery = createDelivery(deps)
  const add = (overrides) =>
    delivery.enqueue({
      workspaceId: 'one',
      accountId: 'acct',
      format: 'text',
      body: 'Bài thử',
      mode: 'api',
      scheduledAt: START,
      idempotencyKey: 'key',
      ...overrides,
    })
  return { now: (n) => (now = n), delivery, add, calls, db, deps, first: () => delivery.list('one')[0] }
}
test('catalogs expose only implemented automatic formats', () => {
  assert.equal(new Set(catalog.map((p) => p.id)).size, catalog.length)
  for (const p of catalog) {
    assert.ok(Array.isArray(p.fields), p.id)
    assert.ok(
      p.automatic.every((f) => p.formats.includes(f)),
      p.id,
    )
  }
})
test('workspace isolation, schedule, deduplication and completion', async (t) => {
  const h = harness(t)
  const post = h.add({ mode: 'manual', scheduledAt: START + 100 })
  assert.equal(h.add({ mode: 'manual', scheduledAt: START + 100 }).id, post.id)
  assert.throws(() => h.add({ body: 'khác' }), /chống trùng/)
  await h.delivery.tick()
  assert.equal(h.first().status, 'scheduled')
  assert.deepEqual(h.delivery.list('other'), [])
  h.now(START + 101)
  await h.delivery.tick()
  assert.equal(h.first().status, 'awaiting_manual')
  assert.throws(() => h.delivery.complete('other', post.id))
  assert.equal(h.delivery.complete('one', post.id).status, 'published')
  assert.throws(() => h.delivery.removeForEdit('one', post.id))
  assert.equal(h.calls.length, 0)
})
test('two workers cannot publish one job twice', async (t) => {
  const h = harness(t)
  h.add({})
  const peer = createDelivery(h.deps)
  await Promise.all([h.delivery.tick(), peer.tick()])
  assert.equal(h.calls.length, 1)
  assert.equal(h.first().remoteId, 'rid')
  assert.equal(h.first().status, 'published')
})
test('rate limit waits the indicated time; uncertain outcomes never retried', async (t) => {
  const h = harness(t, {
    run: (_url, _opts, n) =>
      n === 1 ? response({}, 429, { 'retry-after': '130' }) : response({}, 502),
  })
  h.add({})
  await h.delivery.tick()
  assert.equal(h.first().nextAt, START + 130000)
  h.now(START + 130001)
  await h.delivery.tick()
  assert.equal(h.first().status, 'needs_review')
  assert.throws(() => h.delivery.retry('one', h.first().id))
  await h.delivery.tick()
  assert.equal(h.calls.length, 2)
  assert.throws(() => h.delivery.complete('one', h.first().id, 'checked'))
  const review = h.delivery.operations.list('one').items[0]
  h.delivery.operations.reconcile(
    { id: 'operator', name: 'Operator', role: 'editor', workspaceId: 'one' },
    {
      id: review.id,
      expectedRevision: review.revision,
      decision: 'published',
      note: 'Confirmed on the channel',
      remoteId: 'checked',
    },
  )
  assert.equal(h.first().remoteId, 'checked')
})
test('known 4xx can be retried after correcting settings', async (t) => {
  const h = harness(t, {
    run: (_url, _opts, n) =>
      n === 1 ? response({ token: 'do not leak' }, 403) : response({ data: { id: 'sent' } }),
  })
  h.add({})
  await h.delivery.tick()
  assert.equal(h.first().status, 'failed')
  assert.doesNotMatch(h.first().detail, /do not leak/)
  h.delivery.retry('one', h.first().id)
  await h.delivery.tick()
  assert.equal(h.first().remoteId, 'sent')
})
test('worker restart preserves uncertain claim without resending', async (t) => {
  const h = harness(t)
  const post = h.add({})
  h.db
    .prepare("UPDATE delivery_jobs SET status='sending', claim='dead',leaseUntil=? WHERE id=?")
    .run(START - 1, post.id)
  await h.delivery.tick()
  assert.equal(h.calls.length, 0)
  assert.equal(h.first().status, 'needs_review')
})
test('Threads container ID is saved across ticks until published ID exists', async (t) => {
  const h = harness(t, {
    platform: 'threads',
    config: { userId: '123' },
    run: (_url, _opts, n) =>
      response(
        [{ id: '789' }, { status: 'IN_PROGRESS' }, { status: 'FINISHED' }, { id: '1000' }][n - 1],
      ),
  })
  h.add({ format: 'photo', mediaUrl: 'https://example.com/a.jpg' })
  await h.delivery.tick()
  assert.equal(h.db.prepare('SELECT checkpoint FROM delivery_jobs').get().checkpoint, '789')
  assert.equal(h.first().checkpoint, undefined)
  h.now(h.first().nextAt)
  await h.delivery.tick()
  assert.equal(h.first().status, 'scheduled')
  h.now(h.first().nextAt)
  await h.delivery.tick()
  assert.equal(h.first().remoteId, '1000')
  assert.equal(h.calls.length, 4)
})
test('manual-only groups and unsupported API formats cannot accidentally publish', (t) => {
  const h = harness(t, { platform: 'facebook_group' })
  assert.throws(() => h.add({ mode: 'api' }), /thủ công/)
  const post = h.add({ mode: 'manual' })
  assert.equal(h.delivery.cancel('one', post.id).status, 'cancelled')
  h.delivery.removeForEdit('one', post.id)
  assert.equal(h.delivery.list('one').length, 0)
})
test('Telegram reply subscription validates secret, chat, and command and deduplicates updates', async (t) => {
  const webhookSecret = 'test_secret_with_adequate_length'
  const h = harness(t, {
    platform: 'telegram',
    config: { chatId: '-123', replyKeyword: '/info', replyText: 'Giờ mở cửa.' },
    secrets: { botToken: '123:aaaaaaaaaaaa', webhookSecret },
    run: () => response({ ok: true, result: { message_id: 917 } }),
  })
  const payload = {
    update_id: 77,
    message: { message_id: 15, chat: { id: -123 }, from: { is_bot: false }, text: '/info' },
  }
  const receive = (secret, body) => h.delivery.acceptTelegramUpdate('one', 'acct', secret, body)
  assert.throws(() => receive('incorrect', payload), /Webhook/)
  assert.equal(
    receive(webhookSecret, { ...payload, message: { ...payload.message, chat: { id: -13 } } }).accepted,
    false,
  )
  assert.equal(
    receive(webhookSecret, { ...payload, message: { ...payload.message, from: { is_bot: true } } })
      .accepted,
    false,
  )
  assert.equal(receive(webhookSecret, payload).accepted, true)
  h.now(START + 120)
  assert.equal(receive(webhookSecret, payload).accepted, true)
  await h.delivery.tick()
  assert.equal(h.first().remoteId, '917')
  assert.equal(h.calls.length, 1)
  assert.equal(JSON.parse(h.calls[0][1].body).reply_parameters.message_id, 15)
})
test('YouTube pilot gated until approval, and successful responses require ID', async (t) => {
  const h = harness(t, { platform: 'youtube', config: { channelId: 'UC123' } })
  h.add({ format: 'community' })
  await h.delivery.tick()
  assert.equal(h.first().status, 'failed')
  assert.equal(h.calls.length, 0)
  assert.throws(() => h.add({ format: 'video', mediaUrl: 'http://127.0.0.1/a' }), /tải lên/)
})
test('Facebook Reel uploads and commits once, polling its existing ID until public', async (t) => {
  const h = harness(t, {
    platform: 'facebook_page',
    config: { pageId: '12' },
    run: (_url, _opts, n) =>
      response(
        [
          { video_id: '818' },
          { success: true },
          { success: true },
          { status: { video_status: 'processing' } },
          { status: { video_status: 'ready', publishing_phase: { status: 'complete' } } },
        ][n - 1],
      ),
  })
  const post = h.add({ format: 'reel', mediaUrl: 'https://example.com/teaser.mp4' })
  await h.delivery.tick()
  assert.equal(h.calls.length, 3)
  assert.throws(() => h.delivery.removeForEdit('one', post.id))
  assert.throws(() => h.delivery.cancel('one', post.id))
  assert.equal(h.calls[1][0], 'https://rupload.facebook.com/video-upload/v27.0/818')
  assert.equal(h.calls[1][1].headers.file_url, 'https://example.com/teaser.mp4')
  for (let i = 0; i < 2; i++) {
    h.now(h.first().nextAt)
    await h.delivery.tick()
  }
  assert.equal(h.first().remoteId, '818')
  assert.equal(h.calls.filter(([, o]) => o.method === 'POST').length, 3)
})
test('Facebook Reel finish timeout does not trigger another publish', async (t) => {
  const h = harness(t, {
    platform: 'facebook_page',
    config: { pageId: '12' },
    run: (_url, _opts, n) => {
      if (n === 3) throw Error('socket closed')
      return response(n === 1 ? { video_id: '818' } : { success: true })
    },
  })
  const post = h.add({ format: 'reel', mediaUrl: 'https://example.com/a.mp4' })
  await h.delivery.tick()
  assert.equal(h.first().status, 'needs_review')
  assert.throws(() => h.delivery.retry('one', post.id))
  await h.delivery.tick()
  assert.equal(h.calls.length, 3)
})
test('Facebook video status lookup rejection cannot make a published upload repeatable', async (t) => {
  const h = harness(t, {
    platform: 'facebook_page',
    config: { pageId: '12' },
    run: (_url, _opts, n) => (n === 1 ? response({ id: '112' }) : response({}, 403)),
  })
  const post = h.add({ format: 'video', mediaUrl: 'https://example.com/video.mp4' })
  await h.delivery.tick()
  h.now(h.first().nextAt)
  await h.delivery.tick()
  assert.equal(h.first().status, 'needs_review')
  assert.throws(() => h.delivery.retry('one', post.id))
  assert.equal(h.calls.filter(([, o]) => o.method === 'POST').length, 1)
})
test('changed bindings and migrated unbound jobs stop before publication', async (t) => {
  const h = harness(t)
  const p = h.add({})
  for (const key of ['other-account', null]) {
    h.db.prepare("UPDATE delivery_jobs SET bindingKey=?,status='scheduled' WHERE id=?").run(key, p.id)
    await h.delivery.tick()
    assert.equal(h.first().status, 'failed')
    assert.equal(h.calls.length, 0)
  }
})
test('account pause preserves an accepted video and resumes with a GET only', async (t) => {
  const config = { pageId: '12' }
  const h = harness(t, {
    platform: 'facebook_page',
    config,
    run: (_url, _opts, n) =>
      n === 1
        ? response({ id: '321' })
        : response({ status: { video_status: 'ready', publishing_phase: { status: 'complete' } } }),
  })
  h.add({ format: 'video', mediaUrl: 'https://example.com/recap.mp4' })
  await h.delivery.tick()
  assert.equal(h.calls.length, 1)
  config.paused = 'yes'
  h.now(h.first().nextAt)
  await h.delivery.tick()
  assert.equal(h.calls.length, 1)
  assert.match(h.first().detail, /tạm dừng/)
  config.paused = 'no'
  h.now(h.first().nextAt)
  await h.delivery.tick()
  assert.equal(h.first().remoteId, '321')
  assert.equal(h.calls[1][1].method, 'GET')
})
