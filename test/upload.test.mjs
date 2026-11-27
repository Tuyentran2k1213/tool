import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import { createChannels } from '../backend/channels.mjs'
import { createDelivery } from '../backend/delivery.mjs'
import { openStore } from '../backend/storage.mjs'
import { uploadYouTube } from '../backend/youtube-upload.mjs'

const BYTES = Buffer.from('0123456789abcdefghijklmnop')
const SESSION =
  'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=sensitive-session-example'
const MEDIA_ID = 'f'.repeat(32)
const TOKEN = 'testing-access-token'
const CHANNEL = 'channel-A'
const json = (value) => new Response(JSON.stringify(value))
const progress = (range, seconds) => {
  const headers = new Headers()
  if (range !== null) headers.set('range', range)
  if (seconds !== undefined) headers.set('retry-after', String(seconds))
  return new Response(null, { status: 308, headers })
}
const consume = async (stream) => {
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}
async function fixture(t, { onPut, channel = CHANNEL, location = SESSION, overrides = {} } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'kenh-youtube-test-'))
  const filename = join(dir, 'media'),
    dbPath = join(dir, 'test.sqlite'),
    key = randomBytes(32).toString('hex')
  await writeFile(filename, BYTES)
  const requests = []
  let putCount = 0
  const fetchImpl = async (url, opts) => {
    const headers = new Headers(opts.headers)
    assert.equal(headers.get('authorization'), 'Bearer ' + TOKEN)
    assert.ok(opts.signal instanceof AbortSignal)
    const event = { url, method: opts.method || 'GET', headers, body: opts.body, signal: opts.signal }
    requests.push(event)
    if (event.method === 'GET') return json({ items: [{ id: channel }] })
    if (event.method === 'POST') return new Response(null, { headers: { location } })
    assert.equal(opts.redirect, 'manual')
    assert.equal(url, SESSION)
    return onPut(event, ++putCount)
  }
  const media = {
    get: (wid, mid) =>
      wid === 'one' && mid === MEDIA_ID ? { filename, mime: 'video/mp4', size: BYTES.length } : null,
  }
  let store,
    channels,
    delivery,
    aid,
    now = Date.now()
  function startup() {
    store = openStore(dbPath, key)
    channels = createChannels(store, media)
    delivery = createDelivery({ db: store.db, getAccount: channels.get, fetchImpl, clock: () => now })
  }
  startup()
  t.after(async () => {
    store.db.close()
    await rm(dir, { recursive: true, force: true })
  })
  store.db.prepare('INSERT INTO workspaces VALUES(?,?)').run('one', 'Test')
  aid = channels.route(
    '/api/accounts',
    {
      name: 'YouTube',
      platform: 'youtube',
      settings: { channelId: CHANNEL, ...overrides },
      secrets: { accessToken: TOKEN },
    },
    { workspaceId: 'one', role: 'owner' },
  ).id
  const job = {
    id: 'job',
    checkpoint: '',
    polls: 0,
    title: 'Video',
    body: 'Mô tả',
    mediaUrl: 'local:' + MEDIA_ID,
  }
  const step = async () => {
    const result = await uploadYouTube({ account: channels.get('one', aid), job, fetchImpl })
    if (result.checkpoint) {
      job.checkpoint = result.checkpoint
      job.polls++
    }
    return result
  }
  return {
    requests,
    filename,
    dir,
    job,
    step,
    aid,
    get account() {
      return channels.get('one', aid)
    },
    fetchImpl,
    get db() {
      return store.db
    },
    get delivery() {
      return delivery
    },
    get now() {
      return now
    },
    restart: () => {
      store.db.close()
      startup()
    },
    advance: (value) => {
      now = value
    },
  }
}
const review = (e) =>
  e.deliveryState === 'needs_review' && !e.message.includes('sensitive-session-example')
test('temporary ownership lookup failure pauses an existing session without sending data', async (t) => {
  const h = await fixture(t, {
    onPut: async ({ body }, n) => {
      if (n === 1) {
        assert.equal(body, undefined)
        return progress(null)
      }
      assert.deepEqual(await consume(body), BYTES)
      return json({ id: 'after-auth-recovery' })
    },
  })
  await h.step()
  const deferred = await uploadYouTube({
    account: h.account,
    job: h.job,
    fetchImpl: async (url) => {
      assert.ok(String(url).includes('mine=true'))
      return new Response(null, { status: 503, headers: { 'retry-after': '20' } })
    },
  })
  assert.equal(deferred.wait, 20000)
  h.job.checkpoint = deferred.checkpoint
  h.job.polls++
  assert.equal((await h.step()).id, 'after-auth-recovery')
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1)
})
test('first dispatch persists an encrypted job-scoped capability before any bytes; private by default', async (t) => {
  const h = await fixture(t, {
    onPut: async ({ body }) => {
      assert.deepEqual(await consume(body), BYTES)
      return json({ id: 'new-video' })
    },
  })
  const first = await h.step()
  assert.equal(first.committed, true)
  assert.ok(first.checkpoint.startsWith('yt1:'))
  assert.ok(!first.checkpoint.includes(SESSION))
  assert.deepEqual(
    h.requests.map((r) => r.method),
    ['GET', 'POST'],
  )
  const metadata = JSON.parse(h.requests[1].body)
  assert.equal(metadata.status.privacyStatus, 'private')
  assert.equal(metadata.snippet.title, h.job.title)
  assert.throws(() => h.account.unsealUploadState('another-job', first.checkpoint.slice(4)))
  assert.deepEqual(await h.step(), { id: 'new-video' })
})

test('wrong account, unsafe redirect, and mismatched on-disk file fail before sending data', async (t) => {
  for (const options of [
    { channel: 'wrong-channel' },
    { location: 'https://www.googleapis.com.example.com/upload/a' },
    { location: 'https://user@www.googleapis.com/upload/a' },
    { location: 'https://www.googleapis.com:8443/upload/a' },
    { location: 'https://storage.googleapis.com/upload/a' },
    { location: 'https://www.googleapis.com/youtube/v3/videos' },
  ]) {
    const h = await fixture(t, options)
    await assert.rejects(h.step(), (e) => e.deliveryState === 'failed')
    assert.ok(!h.requests.some((r) => r.method === 'PUT'))
  }
  const h = await fixture(t)
  await writeFile(h.filename, 'truncated')
  await assert.rejects(h.step(), (e) => e.deliveryState === 'failed')
  assert.equal(h.requests.length, 0)
})

test('lost PUT, status probe and inclusive Range continue from the first unreceived byte', async (t) => {
  const h = await fixture(t, {
    onPut: async ({ headers, body }, n) => {
      if (n === 1) {
        await consume(body)
        throw new TypeError('response dropped')
      }
      if (n === 2) {
        assert.equal(body, undefined)
        assert.equal(headers.get('content-length'), '0')
        assert.equal(headers.get('content-range'), 'bytes */' + BYTES.length)
        return progress('bytes=0-7')
      }
      assert.equal(headers.get('content-range'), 'bytes 8-25/26')
      assert.equal(headers.get('content-length'), '18')
      assert.deepEqual(await consume(body), BYTES.subarray(8))
      return json({ id: 'same-video' })
    },
  })
  await h.step()
  const recovery = await h.step()
  assert.ok(recovery.wait > 0)
  assert.deepEqual(await h.step(), { id: 'same-video' })
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1)
})

test('receipt lost after final byte is recovered using an empty probe without another stream', async (t) => {
  const h = await fixture(t, {
    onPut: async ({ body }, n) => {
      if (n === 1) {
        await consume(body)
        return new Response(null, { status: 503, headers: { 'Retry-After': '60' } })
      }
      assert.equal(body, undefined)
      return json({ id: 'already-published' })
    },
  })
  await h.step()
  assert.equal((await h.step()).wait, 60000)
  assert.equal((await h.step()).id, 'already-published')
  assert.equal(h.requests.filter((r) => r.method === 'PUT' && r.body).length, 1)
})

test('Google Retry-After and empty Range are honored before retransmitting from zero', async (t) => {
  const h = await fixture(t, {
    onPut: async ({ body, headers }, n) => {
      if (n === 1) throw Error('temporary timeout')
      if (n === 2) {
        assert.equal(body, undefined)
        return progress(null, 21)
      }
      assert.equal(headers.get('content-range'), 'bytes 0-25/26')
      assert.deepEqual(await consume(body), BYTES)
      return json({ id: 'sent' })
    },
  })
  await h.step()
  await h.step()
  assert.equal((await h.step()).wait, 21000)
  assert.equal((await h.step()).id, 'sent')
  // Windows will fail this operation if a read handle leaked.
  await rename(h.filename, join(h.dir, 'verified-closed'))
})

test('malformed range, final unexplained session expiry and redirect never create another video', async (t) => {
  for (const response of [
    progress('bytes=1-7'),
    progress('bytes=0-1000'),
    new Response(null, { status: 404 }),
    new Response(null, { status: 308, headers: { location: 'https://example.org/private' } }),
  ]) {
    const h = await fixture(t, {
      onPut: async ({ body }, n) => {
        if (n === 1) {
          await consume(body)
          throw Error()
        }
        return response
      },
    })
    await h.step()
    await h.step()
    await assert.rejects(h.step(), review)
    assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1)
    assert.equal(h.requests.filter((r) => r.method === 'PUT' && r.body).length, 1)
  }
})

test('retry budget releases worker slots and data streams while waiting; errors contain no credentials', async (t) => {
  const h = await fixture(t, {
    onPut: async ({ body }) => {
      if (body) await consume(body)
      throw Error(SESSION + ' ' + TOKEN)
    },
  })
  await h.step()
  const waits = []
  for (let i = 0; i < 5; i++) waits.push((await h.step()).wait)
  assert.deepEqual(waits, [1000, 2000, 4000, 8000, 16000])
  await assert.rejects(h.step(), review)
  assert.equal(h.requests.filter((r) => r.method === 'PUT' && r.body).length, 1)
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1)
})

test('reopening DB after an expired worker lease probes Google and uses its new offset', async (t) => {
  const h = await fixture(t, {
    onPut: async ({ body, headers }, n) => {
      if (n === 1) {
        await consume(body)
        return progress('bytes=0-4', 30)
      }
      if (n === 2) {
        assert.equal(body, undefined)
        return progress('bytes=0-9')
      }
      assert.equal(headers.get('content-range'), 'bytes 10-25/26')
      assert.deepEqual(await consume(body), BYTES.subarray(10))
      return json({ id: 'after-restart' })
    },
  })
  const posted = h.delivery.enqueue({
    workspaceId: 'one',
    accountId: h.aid,
    format: 'shorts',
    mode: 'api',
    mediaUrl: h.job.mediaUrl,
    body: 'test',
    scheduledAt: h.now,
    idempotencyKey: 'once',
  })
  await h.delivery.tick()
  const pending = h.db.prepare('SELECT * FROM delivery_jobs WHERE id=?').get(posted.id)
  assert.equal(pending.status, 'scheduled')
  assert.ok(pending.checkpoint.startsWith('yt1:'))
  assert.ok(!JSON.stringify(pending).includes('sensitive-session-example'))
  assert.ok(!Object.keys(h.delivery.list('one')[0]).includes('checkpoint'))
  // Power loss during the subsequent PUT: Google may have accepted more bytes
  // than the last locally persisted offset. Simulate reopening the real SQLite file.
  h.db
    .prepare("UPDATE delivery_jobs SET status='sending',claim='old-process',leaseUntil=? WHERE id=?")
    .run(h.now - 1, posted.id)
  h.restart()
  await h.delivery.tick()
  const done = h.delivery.list('one')[0]
  assert.equal(done.status, 'published')
  assert.equal(done.remoteId, 'after-restart')
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1)
})

test('an aborted data request is closed, backs off and recovers without starting another upload', async (t) => {
  const original = AbortSignal.timeout.bind(AbortSignal)
  let stream,
    releasedAfterTimeout = false
  t.mock.method(AbortSignal, 'timeout', (milliseconds) => {
    if (milliseconds !== 1_800_000) return original(milliseconds)
    const controller = new AbortController()
    setTimeout(() => controller.abort(new Error('timed out')), 20)
    return controller.signal
  })
  const h = await fixture(t, {
    onPut: async ({ body, signal }, n) => {
      if (n !== 1) return json({ id: 'received-during-timeout' })
      stream = body
      await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
      releasedAfterTimeout = true
      throw signal.reason
    },
  })
  await h.step()
  assert.ok((await h.step()).wait > 0)
  assert.ok(releasedAfterTimeout && stream.destroyed)
  assert.equal((await h.step()).id, 'received-during-timeout')
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1)
})

test('a changed source or modified encrypted session is rejected before another HTTP request', async (t) => {
  for (const change of ['media', 'ciphertext', 'job']) {
    const h = await fixture(t)
    await h.step()
    if (change === 'media') await writeFile(h.filename, 'shorter file')
    if (change === 'ciphertext') h.job.checkpoint = 'yt1:corrupted'
    if (change === 'job') h.job.id = 'other-job'
    await assert.rejects(h.step(), review)
    assert.equal(h.requests.length, 2)
  }
})
