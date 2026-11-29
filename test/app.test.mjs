import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createApp } from '../backend/app.mjs'
const origin = 'http://127.0.0.1:4317',
  secret = 'unit-test-only-secret-'.repeat(3),
  password = 'example-password-for-test'
test('operations endpoints expose authenticated workspace receipts and journal transitions', async (t) => {
  const { call, owner, delivery } = await harness(t, {
    clock: () => Date.now() + 10_000,
    fetchImpl: async () => new Response(null, { status: 503 }),
  })
  const account = (
    await call(
      '/api/accounts',
      { name: 'Kênh X', platform: 'x', secrets: { accessToken: 'test-value' } },
      owner,
    )
  ).data
  await call(
    '/api/posts',
    {
      title: 'Test',
      body: 'Hi',
      scheduledAt: new Date(Date.now() + 1000).toISOString(),
      targets: [{ accountId: account.id, format: 'text', mode: 'api' }],
    },
    owner,
  )
  await delivery.tick()
  const url = '/api/operations?status=needs_review&accountId=' + account.id
  assert.equal((await call(url)).status, 401)
  const item = (await call(url, undefined, owner)).data.items[0]
  assert.equal(item.attempts, 1)
  assert.equal((await call('/api/targets/confirm', { id: item.id }, owner)).status, 409)
  const action = {
    id: item.id,
    decision: 'published',
    expectedRevision: item.revision,
    note: 'Đã thấy bài trên kênh.',
    remoteId: 'verified-live-id',
  }
  assert.equal((await call('/api/targets/reconcile', action, owner)).status, 200)
  const historyPath = '/api/operations/' + item.id + '/history'
  const history = (await call(historyPath, undefined, owner)).data
  assert.equal(history.events[0].actorName, 'First')
  assert.equal(history.events[0].detail, action.note)
  await call('/api/workspaces', { name: 'Other' }, owner)
  assert.deepEqual((await call(url, undefined, owner)).data.items, [])
  assert.equal((await call(historyPath, undefined, owner)).status, 404)
})
test('per-account slots reserve whole minutes, preserve media and roll back a mixed batch', async (t) => {
  const now = Date.now()
  const monday = new Date(now + 8 * 86_400_000)
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
  monday.setUTCHours(0, 0, 0, 0)
  const base = +monday
  const hour = 3_600_000
  let clock = base + hour
  const calls = []
  const { call, owner, delivery } = await harness(t, {
    clock: () => clock,
    fetchImpl: async (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body) })
      return Response.json({ data: { id: 'posted-once' } })
    },
  })
  const post = async (path, body) => {
    const res = await call('/api/' + path, body, owner)
    assert.equal(res.status, 200, JSON.stringify(res.data))
    return res.data
  }
  const a = (await post('accounts', { name: 'Page A', platform: 'facebook_page' })).id,
    b = (await post('accounts', { name: 'X B', platform: 'x', secrets: { accessToken: 'fixture' } })).id
  const rule = { days: [1], times: ['10:00', '09:00'], revision: 0 }
  const configure = (accountId) => post('post-queue/settings', { ...rule, accountId })
  await configure(a)
  await configure(b)
  assert.equal((await call('/api/post-queue/settings', { ...rule, accountId: a }, owner)).status, 409)
  assert.equal((await call('/api/post-queue/' + a)).status, 401)
  const mediaUrl = 'https://example.org/photo.jpg'
  const target = (accountId) => ({
    accountId,
    format: 'photo',
    mode: 'manual',
    mediaUrl,
    body: 'Nội dung riêng',
  })
  const draft = async (title, ids, scheduledAt) =>
    (await post('posts', { title, body: 'Gốc', targets: ids.map(target), scheduledAt })).id
  await draft('Occupied minute', [a], new Date(base + 2 * hour + 20_000).toISOString())
  const first = await draft('First', [a]),
    second = await draft('Second', [a]),
    other = (
      await post('posts', {
        title: 'Other',
        body: 'Bản tin X',
        targets: [{ accountId: b, format: 'text', mode: 'api' }],
      })
    ).id,
    multi = (
      await post('posts', {
        title: 'Multi',
        targets: [target(a), { accountId: b, format: 'text', mode: 'manual' }],
      })
    ).id
  const queue = (accountId, ids) =>
    call('/api/post-queue/schedule', { accountId, revision: 1, ids }, owner)
  for (const invalid of [other, multi]) assert.equal((await queue(a, [first, invalid])).status, 409)
  assert.equal((await post('state', undefined)).posts.find((p) => p.id === first).scheduledAt, null)
  const results = await Promise.all([queue(a, [second, first]), queue(a, [second, first])])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  const entries = results.find((r) => r.status === 200).data.entries
  assert.deepEqual(entries, [
    { id: second, scheduledAt: new Date(base + 3 * hour).toISOString() },
    { id: first, scheduledAt: new Date(base + 7 * 24 * hour + 2 * hour).toISOString() },
  ])
  assert.equal(
    (await queue(b, [other])).data.entries[0].scheduledAt,
    new Date(base + 2 * hour).toISOString(),
  )
  const saved = (await post('state', undefined)).posts.find((p) => p.id === first).targets
  assert.equal(saved.length, 1)
  assert.equal(saved[0].mediaUrl, mediaUrl)
  assert.equal(saved[0].body, 'Nội dung riêng')
  assert.equal(saved[0].mode, 'manual')
  await delivery.tick()
  assert.equal(calls.length, 0)
  clock = base + 3 * hour
  await delivery.tick()
  await delivery.tick()
  assert.deepEqual(
    calls.map((c) => c.body),
    [{ text: 'Bản tin X' }],
  )
  const delivered = (await post('state', undefined)).posts
  assert.equal(delivered.find((p) => p.id === other).targets[0].status, 'published')
  assert.equal(delivered.find((p) => p.id === second).targets[0].status, 'awaiting_manual')
  await post('workspaces', { name: 'Khác' })
  assert.equal((await call('/api/post-queue/' + a, undefined, owner)).status, 404)
  assert.equal((await queue(a, [first])).status, 404)
})
test('browser handoff authenticates device media, rejects changed destination and opens once across devices and edits', async (t) => {
  const { call, owner, delivery, dir, app } = await harness(t)
  const save = async (path, body) => {
    const r = await call('/api/' + path, body, owner)
    assert.equal(r.status, 200, JSON.stringify(r.data))
    return r.data
  }
  const channel = {
    name: 'Group A',
    platform: 'facebook_group',
    url: 'https://www.facebook.com/groups/groupa',
  }
  const { id: aid } = await save('accounts', channel)
  const { id: other } = await save('accounts', {
    ...channel,
    name: 'Other',
    url: 'https://www.facebook.com/groups/groupb',
  })
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6K0AAAAASUVORK5CYII=',
    'base64',
  )
  const upload = await app.inject({
    method: 'POST',
    url: '/api/media',
    headers: {
      host: '127.0.0.1:4317',
      cookie: owner,
      'content-type': 'image/png',
      'x-filename': 'poster.png',
    },
    payload: image,
  })
  assert.ok(upload.statusCode < 300, upload.body)
  const target = { accountId: aid, format: 'photo', mode: 'manual', mediaUrl: upload.json().url }
  const input = {
    title: 'Meetup',
    body: 'A',
    scheduledAt: new Date(Date.now() - 1000).toISOString(),
    targets: [target],
  }
  const { id: pid } = await save('posts', input)
  await delivery.tick()
  const find = async () => (await save('state')).posts.find((p) => p.id === pid).targets[0]
  const job = await find()
  const db = new DatabaseSync(join(dir, 'studio.sqlite'))
  try {
    const session = (await call('/api/session', undefined, owner)).data
    const { createHash, randomBytes } = await import('node:crypto')
    const device = (name, id) => {
      const token = randomBytes(32).toString('base64url')
      db.prepare(
        'INSERT INTO agent_devices(id,workspace_id,owner_id,name,token_hash,expires_at,created_at,account_ids) VALUES(?,?,?,?,?,?,?,?)',
      ).run(
        name,
        session.workspace.id,
        session.user.id,
        name,
        createHash('sha256').update(token).digest('hex'),
        0,
        0,
        JSON.stringify([id]),
      )
      return (path, body) =>
        call('/api/device-agent/browser/' + path, body, null, {
          headers: { authorization: 'Bearer ' + token },
        })
    }
    const one = device('desk1', aid),
      two = device('desk2', aid),
      outside = device('desk3', other)
    const binding = (await one('accounts')).data.accounts[0]
    assert.equal(binding.url, channel.url)
    assert.deepEqual(Object.keys(binding).sort(), ['id', 'key', 'name', 'platform', 'url'])
    const read = async (path, agent = one) => await agent(path + '/' + job.id)
    assert.equal((await read('media', outside)).status, 404)
    assert.equal((await read('item', outside)).status, 404)
    assert.equal((await read('media')).headers['content-type'], 'image/png')
    const open = (agent, key = binding.key, id = job.id) => agent('open/' + id, { accountId: aid, key })
    assert.equal((await open(one, 'wrong')).status, 409)
    assert.equal((await open(outside)).status, 404)
    const outcomes = await Promise.all([open(one), open(two), open(one)])
    assert.equal(outcomes.filter((r) => r.data.open === true).length, 1)
    assert.equal((await find()).status, 'awaiting_manual')
    assert.deepEqual((await two('jobs/' + aid)).data.jobs, [])
    await save('posts', { ...input, id: pid })
    await delivery.tick()
    const edited = await find()
    assert.notEqual(edited.id, job.id)
    assert.equal((await open(two, binding.key, edited.id)).data.open, false)
    await save('accounts', { ...channel, id: aid, url: 'https://www.facebook.com/groups/changed' })
    assert.equal((await one('item/' + edited.id)).status, 409)
    assert.equal((await one('media/' + edited.id)).status, 409)
    db.prepare('DELETE FROM agent_devices WHERE id=?').run('desk1')
    assert.equal((await one('accounts')).status, 401)
  } finally {
    db.close()
  }
})
async function harness(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kenh-test-'))
  const { beforeBoot, ...config } = options
  const svc = createApp({ secret, dir, origin, scheduler: false, ...config })
  beforeBoot?.(svc.app)
  t.after(async () => {
    await svc.app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  async function call(path, body, cookie, extra = {}) {
    const r = await svc.app.inject({
      url: path,
      method: body === undefined ? 'GET' : 'POST',
      headers: { host: '127.0.0.1:4317', ...(cookie ? { cookie } : {}), ...extra.headers },
      payload: body,
      ...(extra.method ? { method: extra.method } : {}),
    })
    return {
      status: r.statusCode,
      data: r.headers['content-type']?.includes('json') ? r.json() : r.body,
      cookie: r.headers['set-cookie']?.split(';')[0],
      headers: r.headers,
    }
  }
  const boot = await call('/api/bootstrap', {
    email: 'first@example.com',
    name: 'First',
    password,
    workspaceName: 'Nhóm A',
    secret,
  })
  assert.equal(boot.status, 200, JSON.stringify(boot.data))
  assert.ok(boot.cookie)
  return { call, owner: boot.cookie, dir, ...svc }
}
test('workspace switch while the request body is loading cannot write a draft into the new group', async (t) => {
  const gate = Promise.withResolvers(),
    arrived = Promise.withResolvers()
  const { call, owner } = await harness(t, {
    beforeBoot: (app) =>
      app.addHook('preParsing', async (req, _reply, stream) => {
        if (req.url === '/api/posts') {
          arrived.resolve()
          await gate.promise
        }
        return stream
      }),
  })
  const initial = (await call('/api/session', undefined, owner)).data.workspace.id
  const delayed = call('/api/posts', { title: 'Draft in first group', targets: [] }, owner, {
    headers: { 'x-workspace-id': initial },
  })
  await arrived.promise
  try {
    assert.ok((await call('/api/workspaces', { name: 'Second' }, owner)).data.id)
  } finally {
    gate.resolve()
  }
  assert.equal((await delayed).status, 409)
  assert.deepEqual((await call('/api/state', undefined, owner)).data.posts, [])
})
test('workspace, vault, invite and session isolation', async (t) => {
  const { call, owner, dir } = await harness(t)
  const a = await call(
    '/api/accounts',
    { name: 'Trang', platform: 'x', secrets: { accessToken: 'private-value-sentinel' } },
    owner,
  )
  assert.equal(a.status, 200)
  const before = await call('/api/state', undefined, owner)
  assert.deepEqual(before.data.accounts[0].secretKeys, ['accessToken'])
  assert.ok(!JSON.stringify(before).includes('private-value-sentinel'))
  const db = new DatabaseSync(join(dir, 'studio.sqlite'))
  assert.ok(
    !db.prepare('SELECT encrypted FROM accounts').get().encrypted.includes('private-value-sentinel'),
  )
  db.close()
  assert.equal(
    (await call('/api/configs', { platform: 'x', secrets: { accessToken: 'wrong-account' } }, owner))
      .status,
    400,
  )
  const invitation = await call('/api/members', { role: 'editor', email: 'editor@example.com' }, owner)
  const joinBody = { name: 'Editor', password, token: invitation.data.token }
  const editor = (await call('/api/register', joinBody)).cookie
  assert.ok(editor)
  assert.equal((await call('/api/register', joinBody)).status, 400)
  assert.equal((await call('/api/accounts', { name: 'wrong', platform: 'x' }, editor)).status, 403)
  const newGroup = await call('/api/workspaces', { name: 'Nhóm B' }, editor)
  assert.ok(newGroup.data.id)
  const stale = await call('/api/posts', { title: 'Wrong tab', targets: [] }, editor, {
    headers: { 'x-workspace-id': before.data.workspace.id },
  })
  assert.equal(stale.status, 409)
  assert.equal((await call('/api/state', undefined, editor)).data.posts.length, 0)
  assert.equal((await call('/api/state', undefined, editor)).data.accounts.length, 0)
  assert.equal(
    (
      await call(
        '/api/posts',
        { title: 'thử', targets: [{ accountId: a.data.id, format: 'text' }] },
        editor,
      )
    ).status,
    404,
  )
  assert.equal((await call('/api/workspace/select', { id: newGroup.data.id }, owner)).status, 403)
  assert.equal((await call('/api/state')).status, 401)
  assert.equal(
    (
      await call('/api/accounts', { name: 'test', platform: 'x' }, owner, {
        headers: { origin: 'http://external.test' },
      })
    ).status,
    403,
  )
  assert.equal((await call('/api/logout', {}, owner)).status, 200)
  assert.equal((await call('/api/state', undefined, owner)).status, 401)
})
test('style, draft, transactional recurring schedule and manual confirmation survive a second connection', async (t) => {
  const { call, owner, delivery, dir } = await harness(t, { clock: () => Date.now() + 10_000 })
  const s = await call('/api/styles', { name: 'Chào', body: '{account} | {body}' }, owner)
  const a = (
    await call(
      '/api/accounts',
      { name: 'Group A', platform: 'facebook_group', style: s.data.id },
      owner,
    )
  ).data
  const target = { accountId: a.id, format: 'text', mode: 'manual' }
  const base = { title: 'Bài viết', body: 'Xin chào', targets: [target] }
  const draft = await call('/api/posts', base, owner)
  assert.ok(draft.data.id)
  const at = new Date(Date.now() + 1_000).toISOString()
  const payload = {
    ...base,
    scheduledAt: at,
    repeatCount: 3,
    repeatDays: 1,
    clientRequestId: 'request-key',
  }
  const series = await call('/api/posts', payload, owner)
  assert.equal(series.data.ids.length, 3, JSON.stringify(series))
  assert.deepEqual(series.data, (await call('/api/posts', payload, owner)).data)
  await delivery.tick()
  const rows = (await call('/api/state', undefined, owner)).data.posts
  assert.equal(rows.length, 4)
  const fired = rows.find((p) => p.id === series.data.id).targets[0]
  assert.equal(fired.status, 'awaiting_manual')
  assert.equal(fired.body, 'Group A | Xin chào')
  assert.equal((await call('/api/targets/confirm', { id: fired.id }, owner)).status, 200)
  assert.equal(
    (await call('/api/posts', { ...base, id: series.data.id, scheduledAt: at }, owner)).status,
    409,
  )
  const bad = {
    ...payload,
    clientRequestId: 'bad',
    targets: [target, { ...target, format: 'photo', mode: 'api' }],
  }
  assert.equal((await call('/api/posts', bad, owner)).status, 400)
  const second = createApp({ secret, dir, origin, scheduler: false })
  try {
    const response = await second.app.inject({
      url: '/api/state',
      headers: { host: '127.0.0.1:4317', cookie: owner },
    })
    assert.equal(response.json().posts.length, 4)
  } finally {
    await second.app.close()
  }
})
test('upload is private and bytes are intact', async (t) => {
  const { call, owner } = await harness(t)
  const bytes = Buffer.from([0, 24, 36, 244, 5, 15])
  const up = await call('/api/media', bytes, owner, {
    headers: {
      'content-type': 'video/mp4',
      'x-filename': 'clip.mp4',
      'content-length': String(bytes.length),
    },
  })
  assert.equal(up.status, 200, JSON.stringify(up))
  const path = '/api/media/' + up.data.id
  assert.equal((await call(path)).status, 401)
  assert.equal((await call(path, undefined, owner)).headers['content-length'], String(bytes.length))
  await call('/api/workspaces', { name: 'Other' }, owner)
  assert.equal((await call(path, undefined, owner)).status, 404)
})
test('OAuth state is session-bound, single-use and token never appears in UI', async (t) => {
  const fake = async (url) =>
    new Response(
      JSON.stringify(
        String(url).includes('oauth2.googleapis.com/token')
          ? { access_token: 'hidden_access_123456', refresh_token: 'hidden-refresh', expires_in: 3600 }
          : { items: [{ id: 'channel-a' }] },
      ),
    )
  const { call, owner } = await harness(t, { fetchImpl: fake })
  const a = (
    await call(
      '/api/accounts',
      { name: 'YouTube', platform: 'youtube', settings: { channelId: 'channel-a' } },
      owner,
    )
  ).data
  await call(
    '/api/configs',
    { platform: 'youtube', secrets: { clientId: 'client', clientSecret: 'secret-client-test' } },
    owner,
  )
  const started = await call('/api/oauth/start?account=' + a.id, undefined, owner)
  assert.equal(started.status, 302)
  const state = new URL(started.headers.location).searchParams.get('state'),
    path = '/api/oauth/callback?code=example&state=' + state
  assert.equal((await call(path)).status, 401)
  assert.equal((await call(path, undefined, owner)).status, 302)
  assert.equal((await call(path, undefined, owner)).status, 400)
  const view = await call('/api/state', undefined, owner)
  assert.deepEqual(view.data.accounts[0].secretKeys, ['accessToken', 'refreshToken'])
  assert.ok(!JSON.stringify(view).includes('hidden_access_123456'))
})
