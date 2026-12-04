import test from 'node:test'
import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createApp } from '../backend/app.mjs'
import { nextCheck, selectItems } from '../backend/automation/model.mjs'
import { acquireSource } from '../backend/sources/index.mjs'
import { mediaCapabilities } from '../backend/media-pipeline.mjs'
import { runProgram } from '../media-worker/runtime.mjs'
const secret = 'automation-fixture-only'.repeat(2),
  origin = 'https://studio.example.org'
async function setup(t, overrides = {}, facebookFetch) {
  const dir = await mkdtemp(join(tmpdir(), 'automation-')),
    state = { now: Date.now() + 12000, rows: [], out: [], ai: 0 }
  const svc = createApp({
    secret,
    dir,
    origin,
    scheduler: false,
    clock: () => state.now,
    fetchImpl: async (url, init) => {
      if (facebookFetch && String(url).startsWith('https://graph.facebook.com/'))
        return facebookFetch(new URL(url), init)
      if (url.includes('openai.com')) {
        state.ai++
        const data = JSON.parse(JSON.parse(init.body).messages[1].content)
        const content = data.comments
          ? { outro: 'Còn bạn nghĩ sao?' }
          : data.targets
            ? { title: 'Bản tin', bodies: data.targets.map((t) => 'Tin Việt ' + t.instruction) }
            : { lines: data.lines.map((s) => 'Đã dịch ' + s) }
        return Response.json({
          choices: [{ message: { content: JSON.stringify(content) } }],
          usage: { prompt_tokens: 50, completion_tokens: 11 },
        })
      }
      state.out.push({ url, body: JSON.parse(init.body) })
      return url.includes('api.telegram.org')
        ? Response.json({ ok: true, result: { message_id: 123 } })
        : Response.json({ data: { id: '1234567' } })
    },
    automationDeps: {
      acquireSource: async () => state.rows,
      mediaCapabilities: async () => ({ ffmpeg: true, tts: false, asr: false }),
      ...overrides,
    },
  })
  let cookie
  async function request(url, body, options = {}) {
    return svc.app.inject({
      url,
      method: body === undefined ? 'GET' : 'POST',
      payload: body,
      headers: { host: 'studio.example.org', cookie: cookie || '', ...options },
    })
  }
  async function call(url, body) {
    const response = await request(url, body)
    assert.equal(response.statusCode, 200, response.body)
    return response.json()
  }
  const boot = await request('/api/bootstrap', {
    secret,
    email: 'owner@example.org',
    password: 'test-password-long',
    name: 'Chủ',
  })
  cookie = boot.headers['set-cookie'].split(';')[0]
  const auto = (path, body) => call('/api/automation' + path, body)
  const a = await call('/api/accounts', {
    name: 'Kênh 1',
    platform: 'x',
    style: '{account} | {body}',
    secrets: { accessToken: 'fixture-x-only' },
  })
  const b = await call('/api/accounts', {
    name: 'Kênh 2',
    platform: 'facebook_group',
    style: '{body} #game',
  })
  const source = await auto('/sources', {
    name: 'Tác giả',
    type: 'publisher_json',
    locator: 'https://media.example.org/feed',
    secrets: { feedToken: 'private-publisher-key' },
  })
  const spec = {
    sourceId: source.id,
    name: 'Bản tin',
    rank: 'hot',
    enabled: true,
    frequency: 'interval',
    intervalMinutes: 5,
    approval: 'review',
    aiProvider: 'none',
    targets: [
      { accountId: a.id, format: 'text', mode: 'api', instruction: 'gọn' },
      { accountId: b.id, format: 'text', mode: 'manual', instruction: 'gần gũi' },
    ],
  }
  const row = (externalId, score, age = 0) => ({
    externalId,
    title: 'Game ' + externalId,
    body: 'Original ' + externalId,
    score,
    publishedAt: new Date(state.now - age).toISOString(),
    url: 'https://example.org/news/' + externalId,
  })
  t.after(async () => {
    await svc.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  return { auto, call, request, spec, row, state, source, a, b, dir, ...svc }
}
test('eligible destinations keep their account binding and tags through review; unrelated candidates do not consume quota', async (t) => {
  const { auto, spec, row, state, automation, a, b } = await setup(t)
  const saved = await auto('/recipes', {
    ...spec,
    targets: [
      { ...spec.targets[0], keywords: 'bầu cử, parliament', outputTags: '#ThếGiới' },
      {
        ...spec.targets[1],
        keywords: 'Grand Theft Auto, GTA6',
        sourceTags: '#news',
        outputTags: '#GTA6, #game',
      },
    ],
  })
  state.rows = [
    { ...row('noise', 100), title: 'GTA60', body: '#news' },
    { ...row('fragment', 99), title: 'GTA6', body: 'https://example.org/#news' },
    { ...row('no-tag', 98), title: 'GTA6', body: '#Newsroom' },
    { ...row('gta', 96), title: 'Grand Theft Auto trailer', body: 'Trailer #NEWS' },
    { ...row('world', 90), title: 'Bau cu', body: 'Ngày bỏ phiếu' },
  ]
  await auto('/run', saved)
  await automation.tick()
  const first = (await auto('')).runs[0]
  assert.deepEqual(
    first.targets.map((target) => target.accountId),
    [b.id],
  )
  assert.equal(first.targets[0].body, 'Trailer #NEWS #game\n\n#GTA6')
  await auto('/review', {
    id: first.id,
    decision: 'approve',
    targets: [{ ...first.targets[0], body: 'Bản cuối #gTa6' }],
  })
  assert.equal((await auto('')).runs[0].targets[0].body, 'Bản cuối #gTa6\n\n#game')
  state.now += 5 * 60000
  await automation.tick()
  const next = (await auto('')).runs[0]
  assert.deepEqual(
    next.targets.map((target) => target.accountId),
    [a.id],
  )
  assert.match(next.targets[0].body, /#ThếGiới$/)
})
test('Facebook album video link uses scoped Graph metadata and an ephemeral file only at render; preview stays in review', async (t) => {
  const calls = [],
    id = '9876543',
    cdn = 'https://video.example.fbcdn.net/clip.mp4?proof=secret-fixture'
  const { auto, spec, a, automation, call } = await setup(
    t,
    {
      acquireSource,
      downloadPublisherMedia: async ({ url, destination, allowedHosts, expectedMime }) => {
        assert.equal(url, cdn)
        assert.deepEqual(allowedHosts, ['video.example.fbcdn.net'])
        assert.equal(expectedMime, 'video/mp4')
        await writeFile(destination, 'mock video')
        return { mime: 'video/mp4' }
      },
      runMediaJob: async ({ outputPath }) => {
        await writeFile(outputPath, 'rendered fixture video')
        return { mime: 'video/mp4' }
      },
    },
    (url, init) => {
      assert.equal(init.headers.Authorization, 'Bearer page-fixture')
      assert.ok(url.pathname.endsWith('/' + id))
      const fields = url.searchParams.get('fields')
      calls.push(fields)
      return Response.json(
        fields === 'id,source'
          ? { id, source: cdn }
          : { id, title: 'GTA6 trailer', description: 'Tin mới' },
      )
    },
  )
  const source = await auto('/sources', {
    name: 'Page phim',
    type: 'facebook_page',
    locator: '123',
    secrets: { accessToken: 'page-fixture' },
  })
  const saved = await auto('/recipes', {
    ...spec,
    sourceId: source.id,
    approval: 'auto',
    targets: [{ accountId: a.id, format: 'video', mode: 'manual', keywords: 'GTA6' }],
    media: { enabled: true, rightsConfirmed: true },
  })
  const locator = 'https://www.facebook.com/123/videos/pcb.111/' + id
  await auto('/preview-conversation', { ...saved, locator })
  await automation.tick()
  const result = await auto('')
  assert.equal(result.runs[0]?.status, 'review', JSON.stringify(result.polls))
  assert.ok(result.runs[0].mediaUrl.startsWith('local:'))
  assert.equal(result.runs[0].sourceUrl, 'https://www.facebook.com/watch/?v=' + id)
  assert.equal(calls.length, 2)
  assert.ok(!JSON.stringify(result).includes('secret-fixture'))
  assert.equal((await call('/api/state')).posts.length, 0)
})
test('Page post and video permalinks share the same video deduplication key in one recipe', async (t) => {
  const { auto, spec, state, row, automation } = await setup(t)
  const source = await auto('/sources', {
    name: 'Page',
    type: 'facebook_page',
    locator: '123',
    secrets: { accessToken: 'fixture' },
  })
  const recipe = await auto('/recipes', { ...spec, sourceId: source.id, itemsPerRun: 3 })
  state.rows = [
    { ...row('123_456', 2), facebookVideoId: '678' },
    { ...row('678', 1), facebookVideoId: '678' },
  ]
  await auto('/run', recipe)
  await automation.tick()
  assert.equal((await auto('')).runs.length, 1)
  state.now += 5 * 60000
  await automation.tick()
  assert.equal((await auto('')).runs.length, 1)
})
test('bound Vietnamese SRT skips transcription, translation and optional rewriting; missing cues stop before publication', async (t) => {
  const captions = []
  const { auto, spec, state, row, automation, a } = await setup(t, {
    downloadPublisherMedia: async ({ destination }) => {
      await writeFile(destination, 'original')
      return { mime: 'video/mp4' }
    },
    transcribeMedia: async () => {
      throw Error('ASR unexpectedly invoked')
    },
    runMediaJob: async ({ options, outputPath }) => {
      captions.push(options.cues)
      await writeFile(outputPath, 'rendered')
      return { mime: 'video/mp4' }
    },
  })
  const recipe = await auto('/recipes', {
    ...spec,
    aiProvider: 'openai',
    rewriteAI: false,
    targets: [{ accountId: a.id, format: 'video', mode: 'manual' }],
    media: {
      enabled: true,
      rightsConfirmed: true,
      burnSubtitles: true,
      captionsOnly: true,
      originalFor: 'bound',
      vietnameseSrt: '1\n00:00:00,000 --> 00:00:01,200\nXin chào',
    },
  })
  state.rows = ['bound', 'other'].map((id, i) => ({
    ...row(id, 2 - i),
    mediaUrl: 'https://media.example.org/movie.mp4',
  }))
  await auto('/run', recipe)
  await automation.tick()
  assert.equal((await auto('')).runs[0].status, 'review')
  assert.deepEqual(captions, [[{ start: 0, end: 1.2, text: 'Xin chào' }]])
  state.now += 5 * 60000
  await automation.tick()
  const latest = (await auto('')).runs[0]
  assert.equal(latest.status, 'failed')
  assert.match(latest.detail, /thiếu phụ đề/)
  assert.equal(captions.length, 1)
  assert.equal(state.ai, 0)
})
for (const engine of ['ollama', 'hermes'])
  test(
    engine +
      ' worker handles offline, workspace binding, one claim, validated result and duplicate submission',
    async (t) => {
      const { auto, request, spec, row, state, automation } = await setup(t)
      const device = async (name) => {
        const pairResponse = await request('/api/devices/pair', { name, accountIds: [] })
        assert.equal(pairResponse.statusCode, 201)
        const paired = pairResponse.json()
        const claimResponse = await request('/api/device-agent/claim', { code: paired.code })
        assert.equal(claimResponse.statusCode, 201)
        const claimed = claimResponse.json()
        return {
          id: paired.id,
          send: (path, body) =>
            request('/api/device-agent/ai/' + path, body, {
              authorization: 'Bearer ' + claimed.token,
              cookie: '',
            }),
        }
      }
      const [worker, other] = await Promise.all([device('Laptop'), device('Spare')])
      const config = { engine, model: engine === 'hermes' ? 'hermes-agent' : 'fixture:local' }
      await auto('/ai', { ...config, provider: 'agent', deviceId: worker.id, limit: 2 })
      const recipe = await auto('/recipes', { ...spec, aiProvider: 'agent', enabled: false })
      state.rows = [row('first', 10)]
      await auto('/run', recipe)
      await automation.tick()
      let snapshot = await auto('')
      assert.equal(snapshot.runs[0].status, 'failed')
      assert.match(snapshot.runs[0].detail, /Worker AI/)
      assert.equal(snapshot.aiConfigs[0].usedToday, 0)
      assert.equal((await worker.send('poll', config)).statusCode, 200)
      await auto('/retry', { id: snapshot.runs[0].id })
      const running = automation.tick()
      let job
      try {
        for (let i = 0; i < 50 && !job; i++) {
          await new Promise((resolve) => setTimeout(resolve, 10))
          job = (await worker.send('poll', config)).json().job
        }
        assert.ok(job)
        assert.equal((await worker.send('poll', config)).json().job, null)
        assert.equal((await other.send('result', { id: job.id, text: '{}' })).statusCode, 409)
        const answer = {
          id: job.id,
          text: JSON.stringify({ title: 'Bản biên tập', bodies: ['Bản A', 'Bản B'] }),
        }
        assert.equal((await worker.send('result', answer)).statusCode, 200)
        assert.equal((await worker.send('result', answer)).statusCode, 409)
      } finally {
        if (job) await worker.send('result', { id: job.id, failed: true })
        await running
      }
      snapshot = await auto('')
      assert.equal(snapshot.runs[0].status, 'review', snapshot.runs[0].detail)
      assert.equal(snapshot.runs[0].title, 'Bản biên tập')
      assert.equal(snapshot.aiConfigs[0].usedToday, 1)
      assert.equal(state.ai, 0)
    },
  )
test('MP4 import validates rights and format, coalesces repeated clicks and stores one workspace file', async (t) => {
  let count = 0,
    finish
  const wait = new Promise((resolve) => {
    finish = resolve
  })
  const { auto, request } = await setup(t, {
    downloadYouTube: async ({ id, height, dir }) => {
      assert.equal(id, 'YE7VzlLtp-4')
      assert.equal(height, 360)
      count++
      await wait
      const filename = join(dir, 'result.mp4')
      await writeFile(filename, 'fixture')
      return { filename, mime: 'video/mp4', title: 'Licensed demo', width: 640, height, duration: 3 }
    },
  })
  const opts = {
    kind: 'youtube',
    url: 'https://youtu.be/YE7VzlLtp-4',
    height: 360,
    rightsConfirmed: true,
  }
  for (const invalid of [
    { rightsConfirmed: false },
    { height: 9999 },
    { url: 'https://example.org/clip' },
  ]) {
    assert.equal(
      (await request('/api/automation/video-import', { ...opts, ...invalid })).statusCode,
      400,
    )
  }
  try {
    const [one, two] = await Promise.all([auto('/video-import', opts), auto('/video-import', opts)])
    assert.equal(one.id, two.id)
    assert.equal((await auto('/video-imports'))[0].status, 'running')
  } finally {
    finish()
  }
  let latest
  for (let i = 0; i < 100; i++) {
    latest = (await auto('/video-imports'))[0]
    if (latest.status !== 'running') break
    await new Promise((r) => setTimeout(r, 10))
  }
  assert.equal(latest.status, 'ready', latest.detail)
  assert.equal(latest.detail, '3 s · 640 × 360')
  assert.equal((await request('/api/media/' + latest.mediaId)).body, 'fixture')
  await auto('/video-import', opts)
  assert.equal(count, 1)
})
test('pinned YouTube source reads public metadata and renders original MP4 into review without AI or a YouTube API key', async (t) => {
  const locator = 'https://youtube.com/shorts/YE7VzlLtp-4'
  let downloads = 0
  const { auto, spec, a, automation, state } = await setup(t, {
    acquireSource: (opts) =>
      acquireSource({
        ...opts,
        fetchImpl: async (url) => {
          assert.equal(new URL(url).pathname, '/oembed')
          return Response.json({ title: 'GTA film' })
        },
      }),
    downloadYouTube: async ({ dir, height, id }) => {
      assert.equal(id, 'YE7VzlLtp-4')
      assert.equal(height, 480)
      downloads++
      const filename = join(dir, 'result.mp4')
      await writeFile(filename, 'source')
      return { filename, mime: 'video/mp4' }
    },
    runMediaJob: async ({ outputPath }) => {
      await writeFile(outputPath, 'edited')
      return { mime: 'video/mp4' }
    },
  })
  const source = await auto('/sources', { type: 'youtube_download', locator, name: 'Public video' })
  const recipe = await auto('/recipes', {
    ...spec,
    sourceId: source.id,
    rank: 'latest',
    enabled: false,
    targets: [{ accountId: a.id, mode: 'manual', format: 'video' }],
    media: { enabled: true, rightsConfirmed: true, youtubeHeight: 480 },
  })
  await auto('/run', recipe)
  await automation.tick()
  const run = (await auto('')).runs[0]
  assert.equal(run?.status, 'review', run?.detail)
  assert.equal(downloads, 1)
  assert.equal(state.ai, 0)
})
for (const [approval, rank] of [
  ['auto', 'hot'],
  ['review', 'latest'],
]) {
  test('recurring source to independent account slots / ' + approval, async (t) => {
    const { auto, call, request, state, spec, row, automation, delivery, a, b } = await setup(t)
    const day = new Date(state.now + 2 * 86_400_000).toISOString().slice(0, 10)
    state.now = Date.parse(day + 'T07:00:00+07:00')
    const recipe = { ...spec, approval, rank, timing: 'account_slots' }
    const settings = (id, times) =>
      call('/api/post-queue/settings', {
        accountId: id,
        revision: 0,
        days: [0, 1, 2, 3, 4, 5, 6],
        times,
      })
    assert.equal((await request('/api/automation/recipes', recipe)).statusCode, 409)
    await settings(a.id, ['09:00', '12:00'])
    await settings(b.id, ['19:00'])
    await call('/api/posts', {
      title: 'Occupied',
      body: 'Existing',
      scheduledAt: day + 'T09:00:22+07:00',
      targets: [{ accountId: a.id, format: 'text', mode: 'manual' }],
    })
    const r = await auto('/recipes', recipe)
    state.rows = [row('top', 99, 60000), row('latest', 5)]
    state.now += 5 * 60000
    await automation.tick()
    const read = async () => (await auto('')).runs[0]
    const initial = await read()
    const slug = rank === 'hot' ? 'top' : 'latest'
    assert.ok(initial.sourceUrl.endsWith('/' + slug))
    if (approval === 'review') {
      assert.equal(initial.status, 'review', initial.detail)
      assert.equal((await call('/api/state')).posts.length, 1)
      const edit = {
        id: initial.id,
        decision: 'approve',
        targets: initial.targets.map((v) => ({ ...v, body: v.body + '!' })),
      }
      assert.equal(
        (await request('/api/automation/review', { ...edit, scheduledAt: day + 'T13:00:00+07:00' }))
          .statusCode,
        400,
      )
      const responses = await Promise.all([auto('/review', edit), auto('/review', edit)])
      assert.deepEqual(responses[0], responses[1])
    }
    const run = await read()
    assert.equal(run.status, 'scheduled', run.detail)
    const posts = (await call('/api/state')).posts
    assert.equal(posts.length, 3)
    assert.equal(new Set(run.targets.map((v) => v.postId)).size, 2)
    const suffix = approval === 'review' ? '!' : ''
    for (const [i, [aid, time, text]] of [
      [a.id, '12:00', 'Kênh 1 | Original ' + slug],
      [b.id, '19:00', 'Original ' + slug + ' #game'],
    ].entries()) {
      const link = run.targets[i],
        post = posts.find((p) => p.id === link.postId)
      assert.equal(post.scheduledAt, new Date(day + 'T' + time + ':00+07:00').toISOString())
      assert.equal(link.scheduledAt, post.scheduledAt)
      assert.equal(post.targets.length, 1)
      assert.equal(post.targets[0].accountId, aid)
      assert.equal(post.targets[0].body, text + suffix)
    }
    state.rows = [row(slug, 99)]
    state.now += 5 * 60000
    await automation.tick()
    assert.equal((await auto('')).runs.filter((i) => i.recipeId === r.id).length, 1)
    state.now = Date.parse(day + 'T19:00:01+07:00')
    await delivery.tick()
    await delivery.tick()
    assert.equal(state.out.length, 1)
    const delivered = (await call('/api/state')).posts
    assert.deepEqual(
      run.targets.map((v) => delivered.find((p) => p.id === v.postId).targets[0].status),
      ['published', 'awaiting_manual'],
    )
  })
}
test('new watch item retains both versions for review when the second account has no slot', async (t) => {
  const { state, spec, row, source, a, b, call, auto, request, automation, dir } = await setup(t)
  const configure = (accountId) =>
    call('/api/post-queue/settings', {
      accountId,
      days: [1, 2, 3, 4, 5],
      times: ['18:30'],
      revision: 0,
    })
  await configure(a.id)
  await configure(b.id)
  await auto('/watch', { sourceIds: [source.id], rev: 0, minutes: 1 })
  const recipe = await auto('/recipes', {
    ...spec,
    frequency: 'watch',
    approval: 'auto',
    timing: 'account_slots',
  })
  await automation.tick()
  const db = new DatabaseSync(join(dir, 'studio.sqlite'))
  try {
    db.prepare('DELETE FROM account_post_slots WHERE account_id=?').run(b.id)
  } finally {
    db.close()
  }
  state.now += 2 * 60000
  state.rows = [row('fresh', 5)]
  await automation.tick()
  await automation.tick()
  const item = (await auto('')).runs.find((j) => j.recipeId === recipe.id)
  assert.equal(item.status, 'review', item.detail)
  assert.match(item.detail, /Kênh 2/)
  assert.equal(item.targets.length, 2)
  assert.equal((await call('/api/state')).posts.length, 0)
  const approval = { id: item.id, decision: 'approve' }
  assert.equal((await request('/api/automation/review', approval)).statusCode, 409)
  await configure(b.id)
  await auto('/review', approval)
  assert.equal((await call('/api/state')).posts.length, 2)
  assert.equal(state.ai, 0)
})
test('top-ranked feed → Vietnamese per target → edited approval → exactly one API post and one manual handoff', async (t) => {
  const { auto, call, state, spec, row, automation, delivery, request, dir } = await setup(t)
  await auto('/ai', { provider: 'openai', model: 'fixture', secret: 'private-llm-key', limit: 3 })
  const recipe = await auto('/recipes', { ...spec, aiProvider: 'openai', delayMinutes: 2 })
  state.rows = [row('old', 100, 10 * 86400000), row('cold', 2), row('hot', 40, 60000), row('hot', 40)]
  const enqueued = await auto('/run', recipe)
  assert.deepEqual(await auto('/run', recipe), enqueued)
  await Promise.all([automation.tick(), automation.tick()])
  let stateView = await auto(''),
    run = stateView.runs[0]
  assert.equal(run.status, 'review', run.detail)
  assert.equal(run.sourceUrl, 'https://example.org/news/hot')
  assert.deepEqual(
    run.targets.map((t) => t.body),
    ['Kênh 1 | Tin Việt gọn', 'Tin Việt gần gũi #game'],
  )
  assert.equal(stateView.aiConfigs[0].inputTokens, 50)
  assert.equal(state.ai, 1)
  assert.doesNotMatch(JSON.stringify(stateView), /private-(publisher|llm)-key/)
  const database = new DatabaseSync(join(dir, 'studio.sqlite'), { readOnly: true })
  for (const table of ['auto_ai', 'auto_sources'])
    assert.doesNotMatch(
      JSON.stringify(database.prepare('SELECT * FROM ' + table).all()),
      /private-(publisher|llm)-key/,
    )
  database.close()
  assert.equal((await call('/api/state')).posts.length, 0)
  const edited = {
    id: run.id,
    decision: 'approve',
    title: 'Đã duyệt',
    targets: run.targets.map((t) => ({ ...t, body: t.body + '!' })),
  }
  const post = await auto('/review', edited)
  assert.deepEqual(await auto('/review', edited), post)
  await delivery.tick()
  assert.equal(state.out.length, 0)
  state.now += 2 * 60000
  await delivery.tick()
  assert.equal(state.out.length, 1)
  assert.equal(state.out[0].body.text, 'Kênh 1 | Tin Việt gọn!')
  const saved = (await call('/api/state')).posts[0]
  assert.deepEqual(
    saved.targets.map((t) => t.status),
    ['published', 'awaiting_manual'],
  )
  state.rows = [row('hot', 42)]
  state.now += 4 * 60000
  await automation.tick()
  stateView = await auto('')
  assert.equal(stateView.runs.length, 1)
  assert.equal(stateView.polls[0].status, 'empty')
  assert.equal(state.ai, 1)
  await call('/api/workspaces', { name: 'Khác' })
  assert.equal((await auto('')).runs.length, 0)
  assert.equal((await request('/api/automation/review', edited)).statusCode, 404)
})
test('continuous auto schedule, budget failure, explicit retry and reconfiguration before review', async (t) => {
  const { auto, call, request, state, spec, row, automation } = await setup(t)
  await auto('/ai', { provider: 'openai', model: 'fixture', secret: 'secret', limit: 2 })
  const base = { ...spec, aiProvider: 'openai', dailyBudget: 0, approval: 'auto' },
    recipe = await auto('/recipes', base)
  state.rows = [row('1', 3)]
  state.now += 5 * 60000
  await automation.tick()
  let run = (await auto('')).runs[0]
  assert.equal(run.status, 'failed')
  assert.match(run.detail, /hạn mức/)
  assert.equal(state.ai, 0)
  await auto('/recipes', { ...base, ...recipe, dailyBudget: 1 })
  await auto('/retry', { id: run.id })
  await automation.tick()
  run = (await auto('')).runs[0]
  assert.equal(run.status, 'scheduled', run.detail)
  assert.equal((await call('/api/state')).posts.length, 1)
  const manual = { ...base, ...recipe, enabled: false, dailyBudget: 0, aiProvider: 'none' }
  await auto('/recipes', manual)
  state.rows = [row('2', 5)]
  state.now += 60000
  await auto('/run', recipe)
  await automation.tick()
  run = (await auto('')).runs[0]
  assert.equal(run.status, 'review', run.detail)
  await auto('/recipes', { ...manual, name: 'Đã sửa' })
  assert.equal(
    (await request('/api/automation/review', { id: run.id, decision: 'approve' })).statusCode,
    409,
  )
  assert.equal((await auto('')).runs[0].outdated, true)
  await auto('/recipes', { ...manual, ...recipe, enabled: true, approval: 'auto' })
  await auto('/retry', { id: run.id })
  await automation.tick()
  assert.equal((await auto('')).runs[0].status, 'review')
  await auto('/review', { id: run.id, decision: 'reject' })
  assert.equal((await auto('')).runs[0].status, 'rejected')
})
test('selected Threads conversation renders once for multiple video accounts, review and dedup', async (t) => {
  let renders = 0
  const endings = []
  const { auto, call, request, spec, automation, a, b, state } = await setup(t, {
    acquireSource,
    runCommentReel: async ({ blocks, outputPath, outro }) => {
      endings.push(outro)
      renders++
      assert.deepEqual(blocks, ['Hôm nay thế nào?', 'Rất vui!', 'Hay quá.'])
      await writeFile(outputPath, 'reel')
      return { srt: 'Rất vui!' }
    },
  })
  const source = await auto('/sources', {
    name: 'Đã chọn',
    type: 'threads_selection',
    locator: 'https://www.threads.com/@demo/post/abc?x=1',
    settings: {
      topic: 'Hôm nay thế nào?',
      comments: '2 | Hay quá.\n19 | Rất vui!\n1 | hay quá.\nKhông có số',
    },
  })
  const bytes = Buffer.from('testvideo')
  const upload = (
    await request('/api/media', bytes, {
      'content-type': 'video/mp4',
      'content-length': String(bytes.length),
    })
  ).json()
  const recipe = {
    ...spec,
    sourceId: source.id,
    rank: 'latest',
    targets: [a, b].map((x) => ({ accountId: x.id, format: 'video', mode: 'manual' })),
    media: {
      template: 'thread_comments',
      backgroundId: upload.url,
      enabled: true,
      rightsConfirmed: true,
      commentCount: 20,
      commentOrder: 'reactions',
    },
  }
  const invalid = await request('/api/automation/recipes', {
    ...recipe,
    media: { ...recipe.media, backgroundId: 'missing' },
  })
  assert.equal(invalid.statusCode, 400)
  const saved = await auto('/recipes', { ...recipe, approval: 'auto' })
  await auto('/preview-conversation', saved)
  await automation.tick()
  const run = (await auto('')).runs[0]
  assert.equal(run.status, 'review', run.detail)
  assert.equal((await call('/api/state')).posts.length, 0)
  assert.equal(run.targets.length, 2)
  assert.ok(run.targets.every((t) => t.mediaUrl === run.mediaUrl))
  await auto('/review', { id: run.id, decision: 'approve' })
  assert.equal((await call('/api/state')).posts[0].targets.length, 2)
  state.now += 61000
  await auto('/run', saved)
  await automation.tick()
  assert.equal((await auto('')).runs.length, 1)
  assert.equal(renders, 1)
  assert.equal(state.ai, 0)
  await auto('/ai', { provider: 'openai', model: 'test', secret: 'fixture', limit: 5 })
  const withAI = await auto('/recipes', {
    ...recipe,
    aiProvider: 'openai',
    dailyBudget: 3,
    rewriteAI: false,
    approval: 'review',
    media: { ...recipe.media, aiOutro: true },
  })
  await auto('/run', withAI)
  await automation.tick()
  const edited = (await auto('')).runs.find((r) => r.recipeId === withAI.id)
  assert.equal(edited.status, 'review', edited.detail)
  assert.equal(endings.at(-1), 'Còn bạn nghĩ sao?')
  await auto('/reel-outro', { id: edited.id, expectedMediaUrl: edited.mediaUrl, outro: '' })
  await automation.tick()
  assert.equal(endings.at(-1), '')
  assert.equal(state.ai, 1)
})
test('one-off preview uses a pasted YouTube link with the saved source credentials and requires review', async (t) => {
  const wanted = 'https://www.youtube.com/watch?v=abcDEF123_-'
  const { auto, request, call, automation, a, spec } = await setup(t, {
    acquireSource: async ({ source, secrets }) => {
      assert.equal(source.type, 'youtube_link')
      assert.equal(source.locator, wanted)
      assert.equal(source.settings.order, 'latest')
      assert.equal(secrets.apiKey, 'read-only')
      return [
        {
          externalId: 'abcDEF123_-',
          url: wanted,
          title: 'Tiêu đề gốc',
          body: 'Mô tả dài',
          publishedAt: '2012-01-01T00:00:00Z',
        },
      ]
    },
    readSocialReplies: async (source, id, secrets) => {
      assert.equal(source.type, 'youtube_popular')
      assert.equal(id, 'abcDEF123_-')
      assert.equal(secrets.apiKey, 'read-only')
      return [{ text: 'Bình luận.', author: 'QA', score: 1 }]
    },
    runCommentReel: async ({ blocks, metadata, layout, voiceMode, outputPath }) => {
      assert.deepEqual(blocks, ['Tiêu đề gốc', 'Bình luận.'])
      assert.equal(metadata[1].author, 'QA')
      assert.equal(layout, 'white')
      assert.equal(voiceMode, 'rotate')
      await writeFile(outputPath, 'rendered fixture')
      return { srt: 'Bình luận.' }
    },
  })
  const src = await auto('/sources', {
    name: 'Video nổi',
    type: 'youtube_popular',
    locator: 'VN',
    secrets: { apiKey: 'read-only' },
  })
  const bytes = Buffer.from('bg')
  const { url: backgroundId } = (
    await request('/api/media', bytes, {
      'content-type': 'video/mp4',
      'content-length': String(bytes.length),
    })
  ).json()
  const saved = await auto('/recipes', {
    ...spec,
    sourceId: src.id,
    rank: 'hot',
    approval: 'auto',
    aiProvider: 'openai',
    targets: [{ accountId: a.id, format: 'video', mode: 'manual' }],
    media: {
      enabled: true,
      template: 'thread_comments',
      layout: 'white',
      voiceMode: 'rotate',
      rightsConfirmed: true,
      backgroundId,
    },
  })
  const preview = (locator) => request('/api/automation/preview-conversation', { ...saved, locator })
  assert.equal((await preview('https://x.com/test/status/123')).statusCode, 400)
  assert.equal((await preview('https://youtu.be/abcDEF123_-')).statusCode, 200)
  assert.equal((await preview(wanted)).statusCode, 409)
  await automation.tick()
  const state = await auto('')
  assert.equal(state.runs[0].status, 'review', state.runs[0].detail)
  assert.equal(state.sources.find((s) => s.id === src.id).locator, 'VN')
  assert.equal((await call('/api/state')).posts.length, 0)
})
test('authorized original → ASR → timed Vietnamese → render → scoped preview, subtitle and manual calendar', async (t) => {
  let renders = 0
  const { auto, call, request, state, spec, row, automation, b } = await setup(t, {
    transcribeMedia: async ({ language }) => {
      assert.equal(language, undefined)
      return { language: 'zh', cues: [{ start: 0, end: 1, text: 'Xin' }] }
    },
    downloadPublisherMedia: async ({ destination, allowedHosts }) => {
      assert.deepEqual(allowedHosts, ['media.example.org'])
      await writeFile(destination, 'original')
      return { mime: 'video/mp4' }
    },
    runMediaJob: async ({ options, outputPath }) => {
      renders++
      assert.deepEqual(options.cues, [{ start: 0, end: 1, text: 'Đã dịch Xin' }])
      assert.equal(options.audioMode, 'duck')
      await writeFile(outputPath, 'rendered-mp4-fixture')
      return { mime: 'video/mp4', srt: '1\n00:00:00,000 --> 00:00:01,000\nĐã dịch Xin\n' }
    },
  })
  const recipe = await auto('/recipes', {
    ...spec,
    aiProvider: 'openai',
    targets: [{ accountId: b.id, format: 'video', mode: 'manual' }],
    media: { enabled: true, rightsConfirmed: true, burnSubtitles: true, audioMode: 'duck' },
  })
  await auto('/ai', { provider: 'openai', model: 'fixture', secret: 'secret' })
  state.rows = [{ ...row('clip', 1), mediaUrl: 'https://media.example.org/o.mp4' }]
  await auto('/run', recipe)
  await automation.tick()
  const run = (await auto('')).runs[0]
  assert.equal(run.status, 'review', run.detail)
  assert.equal(state.ai, 2)
  assert.equal(renders, 1)
  const url = '/api/media/' + run.mediaUrl.slice(6) + '/preview',
    preview = await request(url, undefined, { range: 'bytes=0-7' })
  assert.equal(preview.statusCode, 206)
  assert.equal(preview.body, 'rendered')
  assert.match((await request('/api/media/' + run.subtitleUrl.slice(6))).body, /Đã dịch Xin/)
  await auto('/review', { id: run.id, decision: 'approve' })
  assert.equal((await call('/api/state')).posts[0].targets[0].mediaUrl, run.mediaUrl)
  await call('/api/workspaces', { name: 'Khác' })
  assert.equal((await request(url)).statusCode, 404)
})

test('publisher JSON → real FFmpeg captions → auto delivery → private byte-range grant', async (t) => {
  const capabilities = await mediaCapabilities()
  if (!capabilities.ffmpeg) {
    t.skip('FFmpeg codec/filter dependencies unavailable')
    return
  }
  let rows = []
  const { spec, auto, call, request, app, state, automation, delivery, row } = await setup(t, {
    acquireSource: (options) =>
      acquireSource({
        ...options,
        readFeed: async (url) => ({ url, text: JSON.stringify({ items: rows }) }),
      }),
    downloadPublisherMedia: async ({ destination }) => {
      await runProgram('ffmpeg', [
        '-nostdin',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=blue:s=320x240:d=6',
        '-threads',
        '1',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-f',
        'mp4',
        destination,
      ])
      return { mime: 'video/mp4' }
    },
  })
  const telegram = await call('/api/accounts', {
    platform: 'telegram',
    name: 'Bản tin',
    settings: { chatId: '-9999' },
    secrets: { botToken: '123:telegramfixturetoken' },
  })
  await auto('/ai', { provider: 'openai', model: 'fixture', secret: 'test' })
  const recipe = await auto('/recipes', {
    ...spec,
    aiProvider: 'openai',
    approval: 'auto',
    targets: [{ accountId: telegram.id, mode: 'api', format: 'video' }],
    media: {
      enabled: true,
      rightsConfirmed: true,
      burnSubtitles: true,
      audioMode: capabilities.tts ? 'duck' : 'original',
      cleanup: { mode: 'delogo', x: 12, y: 12, w: 25, h: 25 },
    },
  })
  rows = [
    {
      ...row('chinh-chu', 7),
      mediaUrl: 'https://media.example.org/master.mp4',
      transcriptLanguage: 'en',
      cues: [{ start: 0.1, end: 5, text: 'Headlines today.' }],
    },
  ]
  await auto('/run', recipe)
  await automation.tick()
  const run = (await auto('')).runs[0]
  assert.equal(run.status, 'scheduled', run.detail)
  await delivery.tick()
  const published = (await call('/api/state')).posts[0].targets[0]
  assert.equal(published.status, 'published', published.detail)
  const path = new URL(state.out[0].body.video).pathname
  assert.ok(path.startsWith('/published-media/'))
  assert.ok(!JSON.stringify(run).includes(path))
  const fetchAsset = (url, range) => app.inject({ url, headers: { host: 'studio.example.org', range } })
  const partial = await fetchAsset(path, 'bytes=4-7')
  assert.equal(partial.statusCode, 206, partial.body)
  assert.equal(partial.body, 'ftyp')
  assert.equal((await fetchAsset(path, 'bytes=999999999-')).statusCode, 416)
  const invalid = await fetchAsset(path.slice(0, -2) + 'xx', 'bytes=0-7')
  assert.equal(invalid.statusCode, 404)
  state.now += 7 * 3600000
  assert.equal((await fetchAsset(path, 'bytes=4-7')).statusCode, 404)
  assert.equal(
    (await request('/api/media/' + run.mediaUrl.slice(6) + '/preview')).headers['content-type'],
    'video/mp4',
  )
})
test('native top chart ordering takes priority even without a numeric engagement metric', () => {
  const stamp = Date.now(),
    base = { publishedAt: new Date(stamp).toISOString() }
  const rows = [
    { ...base, providerRank: 2, score: 100, externalId: 'second' },
    { ...base, providerRank: 1, externalId: 'first' },
  ]
  assert.deepEqual(
    selectItems(rows, { rank: 'hot', lookbackHours: 1 }, new Set(), stamp).map((r) => r.externalId),
    ['first', 'second'],
  )
  const chronological = [
    ...rows,
    { externalId: 'earlier', publishedAt: new Date(stamp - 1000).toISOString() },
  ]
  const ordered = (rank) =>
    selectItems(chronological, { rank, lookbackHours: 1 }, new Set(['second']), stamp).map(
      (r) => r.externalId,
    )
  assert.deepEqual(ordered('oldest'), ['earlier', 'first'])
  assert.deepEqual(ordered('latest'), ['first', 'earlier'])
  assert.deepEqual(ordered('random').sort(), ['earlier', 'first'])
})

test('reconfigured identity pauses source use until the admin binds the recipe again', async (t) => {
  const { auto, call, state, spec, a, row, automation } = await setup(t)
  const recipe = await auto('/recipes', { ...spec, approval: 'auto' })
  await call('/api/accounts', {
    id: a.id,
    platform: 'x',
    name: 'Nouvelle identité',
    secrets: { accessToken: 'changed-fixture' },
  })
  state.rows = [row('changed', 1)]
  await auto('/run', recipe)
  await automation.tick()
  const blocked = await auto('')
  assert.equal(blocked.polls[0].status, 'failed')
  assert.equal(blocked.runs.length, 0)
  await auto('/recipes', { ...spec, ...recipe })
  state.now += 60000
  await auto('/run', recipe)
  await automation.tick()
  assert.equal((await auto('')).runs[0].status, 'review')
})
test('expired automation claim requires admin retry and releases its unlinked render', async (t) => {
  const { auto, call, dir, state, spec, row, automation } = await setup(t)
  const recipe = await auto('/recipes', spec)
  state.rows = [row('interrupted', 1)]
  await auto('/run', recipe)
  await automation.tick()
  const run = (await auto('')).runs[0]
  const db = new DatabaseSync(join(dir, 'studio.sqlite'))
  const wid = db.prepare('SELECT wid FROM auto_items WHERE id=?').get(run.id).wid
  const mid = '1'.repeat(32)
  await writeFile(join(dir, 'media', mid), 'stage')
  db.prepare("INSERT INTO media VALUES(?,?,?,'video/mp4',5)").run(mid, wid, 'private.mp4')
  db.prepare('INSERT INTO auto_staged VALUES(?,?,?,?)').run(mid, wid, run.id, 'old-worker')
  db.prepare("UPDATE auto_items SET status='processing',claim='old-worker',lease=0 WHERE id=?").run(
    run.id,
  )
  db.close()
  const after = createApp({ dir, secret, origin, scheduler: false, clock: () => state.now })
  try {
    await after.automation.tick()
  } finally {
    await after.app.close()
  }
  const result = await auto('')
  assert.equal(result.runs[0].status, 'failed')
  const check = new DatabaseSync(join(dir, 'studio.sqlite'), { readOnly: true })
  assert.equal(check.prepare('SELECT count(*) n FROM media WHERE id=?').get(mid).n, 0)
  check.close()
  assert.equal((await call('/api/state')).posts.length, 0)
  await auto('/retry', { id: run.id })
  await automation.tick()
  assert.equal((await auto('')).runs[0].status, 'review')
})
test('daily check uses Vietnam time and rolls over midnight', () => {
  const spec = { frequency: 'daily', time: '07:30' }
  assert.equal(
    new Date(nextCheck(Date.parse('2026-01-01T00:29:59Z'), spec)).toISOString(),
    '2026-01-01T00:30:00.000Z',
  )
  assert.equal(
    new Date(nextCheck(Date.parse('2026-01-01T00:30:00Z'), spec)).toISOString(),
    '2026-01-02T00:30:00.000Z',
  )
})

test('watch inbox and event recipe process each fresh source post once, scoped to the workspace', async (t) => {
  const { call, request, auto, automation, spec, state, source, row } = await setup(t)
  const second = await auto('/sources', {
    name: 'Tin phụ',
    type: 'publisher_rss',
    locator: 'https://publisher.example/news',
  })
  const conf = { sourceIds: [source.id, second.id], rev: 0, minutes: 1 }
  const recipe = { ...spec, frequency: 'watch' }
  assert.equal((await request('/api/automation/recipes', recipe)).statusCode, 400)
  await auto('/watch', conf)
  assert.equal((await request('/api/automation/watch', conf)).statusCode, 409)
  const saved = await auto('/recipes', recipe)
  assert.equal((await request('/api/automation/run', saved)).statusCode, 400)
  state.now += 1000
  state.rows = [row('older', 0, 60000), row('fresh', 0), row('fresh', 0)]
  await automation.tick()
  await automation.tick()
  let view = await call('/api/watch')
  assert.equal(view.items.length, 2)
  assert.equal(new Set(view.items.map((i) => i.sid)).size, 2)
  assert.ok(view.items.every((i) => i.externalId === 'fresh'))
  state.now += 60001
  await automation.tick()
  const runs = (await auto('')).runs
  assert.equal(runs.length, 1)
  assert.equal(runs[0].status, 'review', runs[0].detail)
  assert.equal((await call('/api/state')).posts.length, 0)
  await auto('/watch', { ...conf, sourceIds: [], rev: view.rev })
  state.rows = [row('after-stop', 1)]
  state.now += 60001
  await automation.tick()
  assert.equal((await call('/api/watch')).items.length, 2)
  await call('/api/workspaces', { name: 'Autre' })
  view = await call('/api/watch')
  assert.equal(view.items.length, 0)
  assert.equal((await request('/api/automation/watch', conf)).statusCode, 404)
})
test('authenticated provider callbacks wake eligible Pages and deliver only watched X author once', async (t) => {
  const { auto, call, request, automation, state, row } = await setup(t)
  const wid = (await call('/api/session')).workspace.id
  const xs = await auto('/sources', { name: 'Tác giả X', type: 'x_account', locator: 'id:123456' })
  const fb = await auto('/sources', { name: 'Page', type: 'facebook_page', locator: '1234567' })
  await auto('/watch', { sourceIds: [xs.id, fb.id], minutes: 60, rev: 0 })
  await automation.tick()
  const secret = 'fixture-webhook-key-for-test',
    verifyToken = 'only-for-fixture-verify'
  for (const kind of ['x', 'facebook']) await call('/api/watch/hooks', { kind, secret, verifyToken })
  const path = (kind) => '/hooks/watch/' + kind + '/' + wid
  const post = async (kind, body, signed = true) => {
    const raw = JSON.stringify(body)
    const header = kind === 'x' ? 'x-twitter-webhooks-signature-oauth2' : 'x-hub-signature-256'
    return request(path(kind), raw, {
      'content-type': 'application/json',
      [header]: signed
        ? 'sha256=' +
          createHmac('sha256', secret)
            .update(raw)
            .digest(kind === 'x' ? 'base64' : 'hex')
        : 'invalid',
    })
  }
  const challenge = await request(
    path('facebook') + '?hub.mode=subscribe&hub.verify_token=' + verifyToken + '&hub.challenge=123',
  )
  assert.equal(challenge.body, '123')
  assert.equal(
    (await request(path('x') + '?crc_token=abc')).json().response_token,
    'sha256=' + createHmac('sha256', secret).update('abc').digest('base64'),
  )
  state.now += 16000
  const body = {
    data: {
      event_type: 'post.create',
      filter: { user_id: '123456' },
      payload: {
        author_id: '123456',
        id: '98765',
        text: 'New',
        created_at: new Date(state.now).toISOString(),
      },
    },
  }
  assert.equal((await post('x', body, false)).statusCode, 403)
  assert.equal((await call('/api/watch')).items.length, 0)
  assert.equal((await post('x', body)).statusCode, 200)
  await post('x', body)
  assert.equal((await call('/api/watch')).items.length, 1)
  body.data.filter.user_id = body.data.payload.author_id = '654321'
  await post('x', body)
  assert.equal((await call('/api/watch')).items.length, 1)
  const pageBody = (item) => ({
    object: 'page',
    entry: [
      {
        id: '1234567',
        changes: [{ field: 'feed', value: { item, verb: 'add', post_id: '1234567_2' } }],
      },
    ],
  })
  await post('facebook', pageBody('comment'))
  const getPage = async () => (await call('/api/watch')).sources.find((s) => s.sid === fb.id)
  assert.equal((await getPage()).pushAt, 0)
  await post('facebook', pageBody('post'))
  assert.equal((await getPage()).nextAt, state.now)
  state.rows = [row('facebook-2', 0)]
  await automation.tick()
  assert.equal((await call('/api/watch')).items.length, 2)
  assert.doesNotMatch(JSON.stringify(await call('/api/watch')), new RegExp(secret))
  await call('/api/watch/hooks', { kind: 'x', disable: true })
  assert.equal((await post('x', body)).statusCode, 404)
})

test('event → auto schedule → API delivery once across repeated source reads', async (t) => {
  const { call, auto, automation, delivery, spec, state, source, row } = await setup(t)
  await auto('/watch', { sourceIds: [source.id], rev: 0, minutes: 1 })
  await auto('/recipes', { ...spec, frequency: 'watch', approval: 'auto', delayMinutes: 1 })
  state.rows = [row('first', 1)]
  await automation.tick()
  await automation.tick()
  assert.equal((await call('/api/state')).posts.length, 1)
  state.now += 60001
  await automation.tick()
  await delivery.tick()
  await delivery.tick()
  assert.equal(state.out.length, 1)
  assert.deepEqual(
    (await call('/api/state')).posts[0].targets.map((t) => t.status),
    ['published', 'awaiting_manual'],
  )
})
test('editing a source in flight discards the stale read; failed source backs off without blocking another source', async (t) => {
  const started = Promise.withResolvers(),
    held = Promise.withResolvers()
  let calls = 0
  const { auto, call, state, source, row, automation } = await setup(t, {
    acquireSource: async ({ source: s }) => {
      if (s.type === 'publisher_rss') throw Error('private error detail')
      calls++
      if (calls === 1) {
        started.resolve()
        return held.promise
      }
      return [row('new-locator', 1)]
    },
  })
  const bad = await auto('/sources', {
    name: 'Failing feed',
    type: 'publisher_rss',
    locator: 'https://publisher.example/rss',
  })
  await auto('/watch', { sourceIds: [source.id, bad.id], rev: 0, minutes: 1 })
  const before = automation.tick()
  await started.promise
  state.now += 100
  await auto('/sources', {
    id: source.id,
    name: 'Moved',
    type: 'publisher_json',
    locator: 'https://media.example.org/moved',
  })
  held.resolve([row('stale', 1)])
  await before
  await automation.tick()
  const view = await call('/api/watch')
  assert.deepEqual(
    view.items.map((i) => i.externalId),
    ['new-locator'],
  )
  const failed = view.sources.find((s) => s.sid === bad.id)
  assert.equal(failed.status, 'error')
  assert.ok(failed.nextAt > state.now + 60000)
  assert.doesNotMatch(failed.detail, /private error/)
})

test('public HTML preview, then timed watch → review without any API token', async (t) => {
  let article
  const site = 'https://publisher.example.org'
  const service = await setup(t, {
    acquireSource: (opts) =>
      acquireSource({
        ...opts,
        readPage: async (url, opt) => {
          assert.ok(opt.allowedHosts.includes(new URL(url).hostname))
          if (url === site + '/robots.txt')
            return { url, text: 'User-agent: *\nAllow: /', mime: 'text/plain' }
          await opt.beforeRequest(new URL(url), opt.signal)
          return { url, text: article, mime: 'text/html' }
        },
      }),
  })
  const { auto, call, request, automation, spec, state } = service
  const locator = site + '/author'
  const markup = (path, date) =>
    '<article><h2><a href="' +
    path +
    '">News</a></h2><time datetime="' +
    new Date(date).toISOString() +
    '"></time><p>Content</p></article>'
  article = markup('/before', state.now - 60000)
  const preview = await auto('/preview-html', { locator })
  assert.equal(preview.items[0].url, site + '/before')
  assert.equal((await request('/api/automation/preview-html', { locator })).statusCode, 429)
  assert.equal((await call('/api/watch')).items.length, 0)
  const source = await auto('/sources', { type: 'public_html', name: 'Author', locator })
  await auto('/watch', { sourceIds: [source.id], minutes: 1, rev: 0 })
  await auto('/recipes', { ...spec, sourceId: source.id, frequency: 'watch' })
  await automation.tick()
  assert.equal((await call('/api/watch')).items.length, 0)
  state.now += 60001
  article += markup('/fresh', state.now)
  await automation.tick()
  await automation.tick()
  const latest = (await call('/api/watch')).items
  assert.equal(latest.length, 1)
  assert.equal(latest[0].url, site + '/fresh')
  assert.equal((await auto('')).runs[0].status, 'review')
  state.now += 60001
  await automation.tick()
  assert.equal((await auto('')).runs.length, 1)
})

test('topic plans filter before generation, reserve distinct UTC+7 times and approve an explicit batch atomically', async (t) => {
  const { auto, request, call, state, automation, delivery, spec, row } = await setup(t)
  state.now = Date.parse(new Date(state.now + 86400000).toISOString().slice(0, 10) + 'T00:00:00+07:00')
  const r = await auto('/recipes', { ...spec, enabled: false, itemsPerRun: 3 })
  const rule = {
    recipeId: r.id,
    rev: 0,
    active: true,
    topic: 'GTA',
    keywords: ['GTA 6', 'giá vàng'],
    times: ['09:00', '18:30'],
    maxHours: 48,
  }
  await auto('/plan-rule', rule)
  assert.equal((await request('/api/automation/plan-rule', rule)).statusCode, 409)
  assert.equal(
    (await request('/api/automation/recipes', { ...spec, id: r.id, approval: 'auto' })).statusCode,
    409,
  )
  state.rows = [row('gta 60', 100), row('unrelated', 30), row('GTA 6', 12), row('Giá Vàng', 10)]
  await auto('/run', r)
  await automation.tick()
  await automation.tick()
  let plan = await call('/api/planner')
  assert.equal(plan.drafts.length, 2)
  assert.equal(plan.agenda.length, 14)
  assert.equal(plan.agenda.filter((a) => a.status === 'review').length, 2)
  assert.equal((await call('/api/state')).posts.length, 0)
  const proposals = plan.drafts.map((j) => ({
    id: j.id,
    at: j.plannedAt,
    rev: j.rev,
    updatedAt: j.updatedAt,
  }))
  const wid = (await call('/api/session')).workspace.id
  assert.throws(
    () =>
      automation.command(
        'plan-approve',
        { items: proposals },
        { workspaceId: wid, id: 'other-member', role: 'editor' },
      ),
    (e) => e.status === 403,
  )
  const times = proposals.map((s) => s.at).sort()
  assert.deepEqual(times, [state.now + 9 * 3600000, state.now + (18 * 60 + 30) * 60000])
  assert.equal(
    (await request('/api/automation/review', { id: proposals[0].id, decision: 'approve' })).statusCode,
    409,
  )
  assert.equal(
    (
      await request('/api/automation/plan-approve', {
        items: [proposals[0], { ...proposals[1], at: 0 }],
      })
    ).statusCode,
    409,
  )
  assert.equal((await call('/api/state')).posts.length, 0)
  const batch = await auto('/plan-approve', { items: proposals })
  assert.deepEqual(batch, await auto('/plan-approve', { items: proposals }))
  plan = await call('/api/planner')
  assert.equal(plan.drafts.length, 0)
  assert.equal(plan.history.length, 2)
  assert.deepEqual((await call('/api/state')).posts.map((p) => Date.parse(p.scheduledAt)).sort(), times)
  state.now = times[0] - 1
  await delivery.tick()
  assert.equal(state.out.length, 0)
  state.now = times[0]
  await delivery.tick()
  assert.equal(state.out.length, 1)
  await call('/api/workspaces', { name: 'Other' })
  assert.equal((await call('/api/planner')).history.length, 0)
  assert.equal((await request('/api/planner/items/' + proposals[0].id)).statusCode, 404)
})
test('planner respects existing account occupancy, freshness, changed times and late approval', async (t) => {
  const { auto, call, request, automation, spec, state, row, a } = await setup(t)
  state.now = Date.parse(new Date(state.now + 86400000).toISOString().slice(0, 10) + 'T08:00:00+07:00')
  const r = await auto('/recipes', { ...spec, enabled: false })
  const rule = {
    recipeId: r.id,
    rev: 0,
    active: true,
    topic: 'Tổng hợp',
    keywords: [],
    times: ['09:00', '10:00'],
    maxHours: 3,
  }
  await auto('/plan-rule', rule)
  await call('/api/posts', {
    title: 'Other schedule',
    body: 'existing',
    scheduledAt: new Date(state.now + 3600000).toISOString(),
    targets: [{ accountId: a.id, format: 'text', mode: 'manual' }],
  })
  state.rows = [row('market', 1)]
  await auto('/run', r)
  await automation.tick()
  const get = async () => (await call('/api/planner')).drafts[0]
  let d = await get()
  assert.equal(d.plannedAt, state.now + 2 * 3600000)
  const stale = { id: d.id, at: d.plannedAt, rev: d.rev, updatedAt: d.updatedAt }
  await auto('/plan-rule', { ...rule, rev: 1, times: ['10:30'] })
  assert.equal((await request('/api/automation/plan-approve', { items: [stale] })).statusCode, 409)
  d = await get()
  state.now += 4 * 3600000
  assert.equal((await get()).reason, 'expired')
  assert.equal(
    (
      await request('/api/automation/plan-approve', {
        items: [{ ...stale, at: d.plannedAt, rev: d.rev }],
      })
    ).statusCode,
    409,
  )
  assert.equal((await call('/api/state')).posts.length, 1)
})
