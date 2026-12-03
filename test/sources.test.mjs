import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import {
  acquireSource,
  downloadPublisherMedia,
  providerCatalog,
  validateSource,
} from '../backend/sources/index.mjs'
import {
  FEED_BYTES,
  pinnedTransport,
  publicAddress,
  readPublisherFeed,
} from '../backend/sources/network.mjs'

const rootFeed = 'https://feed.example.org/entries'
const dated = '2025-02-01T00:00:00.000Z'
const oldDate = '2024-02-01T00:00:00.000Z'
const src = (type, locator, settings = {}) => ({ type, locator, settings })
const auth = { accessToken: 'secret-sample' }
function fetchFixture(pages, calls = []) {
  return async (url, options) => {
    assert.equal(options.redirect, 'error')
    calls.push({ url, options })
    assert.ok(calls.length <= pages.length, 'unexpected remote call')
    const page = pages[calls.length - 1]
    return new Response(JSON.stringify(page.body ?? page), { status: page.status ?? 200 })
  }
}
const run = (source, secrets, pages, calls) =>
  acquireSource({ source, secrets, fetchImpl: fetchFixture(pages, calls) })
const read = (type, raw, settings = {}) =>
  acquireSource({
    source: src(type, rootFeed, settings),
    secrets: { feedToken: 'manifest-read' },
    readFeed: async (url, opts) => {
      assert.equal(url, rootFeed)
      assert.equal(opts.token, 'manifest-read')
      return { text: typeof raw === 'string' ? raw : JSON.stringify(raw), url }
    },
  })
function response(chunks, status = 200, headers = {}) {
  return Object.assign(Readable.from(chunks), { statusCode: status, headers })
}
const publicDns = async () => [{ address: '93.184.216.34', family: 4 }]
test('cancellation stops source work, pending DNS and partial media imports', async (t) => {
  const off = AbortSignal.abort()
  const unused = () => assert.fail('unexpected request after cancellation')
  await assert.rejects(
    acquireSource({ source: src('x_search', 'news'), secrets: auth, signal: off, fetchImpl: unused }),
    (e) => e.name === 'AbortError',
  )
  const dnsAbort = new AbortController()
  const get = pinnedTransport({
    lookup: () => new Promise(() => {}),
    openRequest: unused,
  })
  const timeout = get(rootFeed, { signal: dnsAbort.signal })
  dnsAbort.abort()
  await assert.rejects(timeout, (e) => e.status === 502)
  const directory = await mkdtemp(join(tmpdir(), 'kenh-cancel-media-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const copying = new AbortController()
  async function* chunks() {
    yield Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
    copying.abort()
    yield Buffer.alloc(2)
  }
  await assert.rejects(
    downloadPublisherMedia({
      url: 'https://feed.example.org/p.png',
      destination: join(directory, 'img'),
      allowedHosts: ['feed.example.org'],
      get: async () => ({ body: Readable.from(chunks()), mime: 'image/png' }),
      signal: copying.signal,
    }),
    (e) => e.name === 'AbortError',
  )
  assert.deepEqual(await readdir(directory), [])
})
const fileGet =
  (bytes, mime = 'image/png') =>
  async (url) => ({ url, mime, body: Readable.from(bytes) })

test('catalog validates locators, sorting and settings at save time', () => {
  assert.equal(new Set(providerCatalog.map((x) => x.id)).size, 27)
  assert.equal(
    validateSource(src('youtube_download', 'https://youtu.be/YE7VzlLtp-4')).locator,
    'https://www.youtube.com/watch?v=YE7VzlLtp-4',
  )
  assert.equal(validateSource(src('youtube_popular', 'vn')).locator, 'VN')
  assert.deepEqual(
    validateSource(src('douyin_items', 'owner', { itemIds: 'aa, aa, bb' })).settings.itemIds,
    ['aa', 'bb'],
  )
  assert.deepEqual(
    validateSource(
      src('publisher_json', rootFeed, { allowedMediaHosts: 'v.example.org, V.example.org' }),
    ).settings.allowedMediaHosts,
    ['v.example.org'],
  )
  for (const bad of [
    src('unknown', 'x'),
    src('publisher_rss', 'http://example.org'),
    src('publisher_rss', 'https://127.0.0.1'),
    src('publisher_rss', 'https://user:pass@example.com'),
    src('publisher_json', 'https://host.example.org:8443'),
    src('publisher_json', rootFeed, { allowedMediaHosts: ['*.example.org'] }),
    src('facebook_page', 'not-id'),
    src('threads_account', 'me', { order: 'hot' }),
    src('youtube_search', 'news', { windowDays: -1 }),
    src('youtube_popular', 'VN', { order: 'latest' }),
    src('douyin_items', 'one', { itemIds: [] }),
  ])
    assert.throws(
      () => validateSource(bad),
      (e) => e.status === 400,
    )
})

test('owner JSON keeps only allowed original files, normalizes transcripts and stable IDs, and ranks scored rows', async () => {
  const cues = [{ start: 0, end: 1.5, text: 'Chào buổi sáng' }]
  const rows = await read(
    'douyin_feed',
    {
      items: [
        {
          id: 'v1',
          content_html: '<p>Clip &amp; ảnh</p><script>gone()</script>',
          url: '/post/1',
          date_published: oldDate,
          score: 99,
          mediaUrl: 'https://cdn.example.org/v.mp4',
          mediaMime: 'video/mp4',
          stemUrl: '/stem.wav',
          imageUrl: 'https://unknown.example.org/img',
          transcript: '  Chào  ',
          transcriptLanguage: 'vi',
          cues,
        },
        { id: 'v1', title: 'duplicate', score: 10 },
        {
          id: 'v2',
          title: 'Second',
          score: 0,
          date_published: dated,
          attachments: [{ url: '/attachment.mp4', mime_type: 'video/mp4' }],
          cues: [{ start: 2, end: 1, text: 'bad' }],
        },
        { id: { nested: true }, title: 'Bad ID', score: 3 },
        { id: 'unranked', title: 'Unranked', date_published: dated },
      ],
    },
    { order: 'hot', allowedMediaHosts: ['cdn.example.org'] },
  )
  assert.deepEqual(
    rows.map((x) => x.externalId),
    ['v1', 'v2'],
  )
  assert.deepEqual(rows[0], {
    externalId: 'v1',
    title: 'Clip & ảnh',
    body: 'Clip & ảnh',
    url: 'https://feed.example.org/post/1',
    publishedAt: oldDate,
    score: 99,
    mediaUrl: 'https://cdn.example.org/v.mp4',
    stemUrl: 'https://feed.example.org/stem.wav',
    mediaMime: 'video/mp4',
    transcript: 'Chào',
    transcriptLanguage: 'vi',
    cues,
  })
  assert.equal(rows[1].mediaUrl, 'https://feed.example.org/attachment.mp4')
  assert.equal(rows[1].cues, undefined)
  await assert.rejects(
    read('publisher_json', [{ id: '1', title: 'No rank' }], { order: 'hot' }),
    /điểm/,
  )
  assert.deepEqual(await read('publisher_json', [], { order: 'hot' }), [])
})

test('RSS and Atom extract content, dates, originals and links without expanding a DTD', async () => {
  const [rss] = await read(
    'publisher_rss',
    '<rss><channel><item><guid>r1</guid><title>Title</title><description><![CDATA[<p>Xin &amp; chào</p>]]></description><link>https://article.example.com/story</link><pubDate>Thu, 01 Feb 2024 00:00:00 GMT</pubDate><enclosure url="/v.mp4" type="video/mp4"/><media:thumbnail url="/p.png"/><score>8</score></item></channel></rss>',
    { order: 'hot' },
  )
  assert.equal(rss.body, 'Xin & chào')
  assert.equal(rss.score, 8)
  assert.equal(rss.publishedAt, oldDate)
  assert.equal(rss.mediaUrl, 'https://feed.example.org/v.mp4')
  assert.equal(rss.imageUrl, 'https://feed.example.org/p.png')
  const [atom] = await read(
    'publisher_rss',
    '<atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:entry><atom:id>id</atom:id><atom:title>Atom</atom:title><atom:link rel="alternate" href="/item"/><atom:link rel="enclosure" href="/hi.wav" type="audio/wav"/><atom:updated>2024-02-01T00:00:00Z</atom:updated></atom:entry></atom:feed>',
  )
  assert.equal(atom.url, 'https://feed.example.org/item')
  assert.equal(atom.mediaMime, 'audio/wav')
  for (const bad of [
    '<!DOCTYPE rss><rss/>',
    '<rss>',
    '<html/>',
    '<rss>' + '<a>'.repeat(40) + '</a>'.repeat(40) + '</rss>',
  ])
    await assert.rejects(read('publisher_rss', bad), (e) => e.status === 400)
})

test('YouTube channel, search and chart issue only fixed metadata reads and implement distinct rankings', async () => {
  const v = (id, views, date) => ({
    id,
    snippet: { title: id, publishedAt: date, thumbnails: { medium: { url: 'https://i.ytimg.com/x' } } },
    statistics: { viewCount: views },
  })
  const videos = { items: [v('new', '2', dated), v('older', '50', oldDate)] }
  const channelCalls = []
  const a = await run(
    src('youtube_channel', '@news', { order: 'hot', limit: 1 }),
    { apiKey: 'demo' },
    [
      { items: [{ contentDetails: { relatedPlaylists: { uploads: 'uploads' } } }] },
      { items: [{ contentDetails: { videoId: 'new' } }, { contentDetails: { videoId: 'older' } }] },
      videos,
    ],
    channelCalls,
  )
  assert.equal(a[0].externalId, 'older')
  assert.equal(a[0].mediaUrl, undefined)
  assert.deepEqual(
    channelCalls.map((c) => c.url.pathname),
    ['/youtube/v3/channels', '/youtube/v3/playlistItems', '/youtube/v3/videos'],
  )
  assert.equal(channelCalls[0].url.searchParams.get('forHandle'), '@news')
  assert.equal(channelCalls[0].options.headers['X-Goog-Api-Key'], 'demo')
  assert.ok(
    channelCalls.every(
      (c) => c.url.origin === 'https://www.googleapis.com' && !String(c.url).includes('demo'),
    ),
  )
  const searchCalls = []
  const b = await run(
    src('youtube_search', 'film', { order: 'hot', windowDays: 5, regionCode: 'vn' }),
    auth,
    [{ items: [{ id: { videoId: 'older' } }] }, videos],
    searchCalls,
  )
  assert.equal(b[0].externalId, 'older')
  assert.equal(searchCalls[0].url.searchParams.get('order'), 'viewCount')
  assert.equal(searchCalls[0].url.searchParams.get('regionCode'), 'VN')
  assert.ok(Date.parse(searchCalls[0].url.searchParams.get('publishedAfter')) < Date.now())
  const chartCalls = []
  const chart = await run(src('youtube_popular', 'vn'), auth, [videos], chartCalls)
  assert.deepEqual(
    chart.map((x) => x.externalId),
    ['new', 'older'],
  )
  assert.equal(chartCalls[0].url.searchParams.get('chart'), 'mostPopular')
})

test('X resolves an account, limits requests and ranks engagement; recent search handles an empty result', async () => {
  const calls = []
  const result = await run(
    src('x_account', '@news', { order: 'hot', limit: 1 }),
    { bearerToken: 'x-demo' },
    [
      { data: { id: '123' } },
      {
        data: [
          { id: '1', text: 'New', created_at: dated },
          {
            id: '2',
            text: 'Old',
            created_at: oldDate,
            public_metrics: { like_count: 2, reply_count: 1, retweet_count: 3, quote_count: 4 },
          },
        ],
      },
    ],
    calls,
  )
  assert.equal(result[0].score, 10)
  assert.equal(result[0].externalId, '2')
  assert.equal(calls[0].url.origin, 'https://api.x.com')
  assert.equal(calls[1].url.pathname, '/2/users/123/tweets')
  assert.equal(calls[1].url.searchParams.get('max_results'), '50')
  const search = []
  assert.deepEqual(
    await run(src('x_search', 'news'), auth, [{ meta: { result_count: 0 } }], search),
    [],
  )
  assert.equal(search[0].url.searchParams.get('query'), 'news')
})

test('Facebook Page and Threads use authorized routes and preserve native TOP order', async () => {
  const calls = []
  const rows = await run(
    src('facebook_page', '314', { order: 'hot', apiVersion: 'v25.0' }),
    auth,
    [
      {
        data: [
          {
            id: 'post',
            message: 'Page post',
            permalink_url: 'https://facebook.com/p',
            shares: { count: 4 },
            comments: { summary: { total_count: 5 } },
            reactions: { summary: { total_count: 3 } },
          },
        ],
      },
    ],
    calls,
  )
  assert.equal(rows[0].score, 12)
  assert.equal(calls[0].url.href.split('?')[0], 'https://graph.facebook.com/v25.0/314/published_posts')
  assert.equal(calls[0].options.headers.Authorization, 'Bearer secret-sample')
  const threadCalls = []
  const posts = {
    data: [
      { id: 'older', text: 'older', timestamp: oldDate },
      { id: 'newer', text: 'newer', timestamp: dated },
    ],
  }
  const ordered = await run(src('threads_search', 'news', { order: 'hot' }), auth, [posts], threadCalls)
  assert.equal(threadCalls[0].url.searchParams.get('search_type'), 'TOP')
  assert.equal(ordered[0].externalId, 'older')
  assert.deepEqual(
    ordered.map((x) => x.providerRank),
    [1, 2],
  )
  for (const [locator, path] of [
    ['@profile', 'profile_posts'],
    ['me', 'me/threads'],
  ]) {
    const profileCalls = []
    const latest = await run(src('threads_account', locator), auth, [posts], profileCalls)
    assert.equal(latest[0].externalId, 'newer')
    assert.equal(profileCalls[0].url.href.split('?')[0], 'https://graph.threads.net/v1.0/' + path)
  }
})

test('TikTok checks owner identity and returns share metadata; Douyin reads only authorized known items', async () => {
  const denied = []
  await assert.rejects(
    run(src('tiktok_account', 'owner'), auth, [{ data: { user: { open_id: 'another' } } }], denied),
    /Open ID/,
  )
  assert.equal(denied.length, 1)
  const calls = []
  const t = await run(
    src('tiktok_account', 'me', { order: 'hot' }),
    auth,
    [
      {
        data: {
          videos: [
            {
              id: 'id',
              view_count: 4,
              create_time: 1706745600,
              share_url: 'https://tiktok.com/sample',
            },
          ],
        },
        error: { code: 'ok' },
      },
    ],
    calls,
  )
  assert.equal(t[0].title, 'Video trên TikTok')
  assert.equal(t[0].publishedAt, oldDate)
  assert.equal(t[0].mediaUrl, undefined)
  assert.equal(calls[0].url.pathname, '/v2/video/list/')
  assert.equal(JSON.parse(calls[0].options.body).max_count, 20)
  const dcalls = []
  const d = await run(
    src('douyin_items', 'open-ID', { itemIds: ['a', 'b'] }),
    auth,
    [
      {
        err_no: 0,
        data: {
          data: {
            list: [
              { item_id: 'a', title: 'private', create_time: 0 },
              {
                item_id: 'b',
                title: 'Public post',
                create_time: 1706745600,
                statistics: { play_count: 5 },
              },
            ],
          },
        },
      },
    ],
    dcalls,
  )
  assert.deepEqual(
    d.map((i) => i.externalId),
    ['b'],
  )
  assert.equal(dcalls[0].url.origin, 'https://open.douyin.com')
  assert.deepEqual(JSON.parse(dcalls[0].options.body), { item_ids: ['a', 'b'] })
  assert.equal(dcalls[0].options.headers['access-token'], 'secret-sample')
  await assert.rejects(
    run(src('douyin_items', 'id', { itemIds: ['a'] }), auth, [{ err_no: 1 }]),
    /Douyin/,
  )
})

test('native errors and malformed upstream payloads do not disclose tokens or response bodies', async () => {
  const source = src('x_search', 'news')
  await assert.rejects(run(source, {}, []), (e) => e.status === 400)
  await assert.rejects(
    run(source, auth, [{ status: 403, body: { error: 'secret-sample' } }]),
    (e) => e.status === 502 && !e.message.includes('secret-sample'),
  )
  for (const payload of ['null', '[1]', 'invalid', 'x'.repeat(FEED_BYTES + 1)]) {
    await assert.rejects(
      acquireSource({ source, secrets: auth, fetchImpl: async () => new Response(payload) }),
      (e) => e.status === 502,
    )
  }
})

test('HTTPS requests pin validated DNS records, restrict redirects and isolate feed authorization', async () => {
  const lookups = [],
    calls = []
  const get = pinnedTransport({
    lookup: async (name) => {
      lookups.push(name)
      return publicDns()
    },
    openRequest: async (url, opts) => {
      const pinned = await new Promise((resolve, reject) =>
        opts.lookup(url.hostname, {}, (err, address) => (err ? reject(err) : resolve(address))),
      )
      assert.equal(pinned, '93.184.216.34')
      assert.equal(opts.servername, url.hostname)
      assert.equal(opts.agent, false)
      calls.push(opts)
      return calls.length === 1
        ? response([], 302, { location: 'https://cdn.example.org/feed' })
        : response(['ok'], 200, { 'content-type': 'application/json' })
    },
  })
  assert.deepEqual(await readPublisherFeed(rootFeed, { token: 'private', get }), {
    text: 'ok',
    url: 'https://cdn.example.org/feed',
  })
  assert.deepEqual(lookups, ['feed.example.org', 'cdn.example.org'])
  assert.equal(calls[0].headers.Authorization, 'Bearer private')
  assert.equal(calls[1].headers.Authorization, undefined)
  assert.equal(calls[0].signal, calls[1].signal)
  const restricted = pinnedTransport({
    lookup: publicDns,
    openRequest: async () => response([], 301, { location: 'https://elsewhere.example.org/media' }),
  })
  await assert.rejects(restricted(rootFeed, { allowedHosts: ['feed.example.org'] }), /Host/)
})

test('blocked network targets, mixed DNS, compressed bodies, oversized responses and redirect loops fail closed', async () => {
  const mixed = [
    { family: 4, address: '1.1.1.1' },
    { family: 4, address: '10.1.2.3' },
  ]
  for (const address of [
    '127.0.0.1',
    '169.254.169.254',
    '192.168.2.1',
    '100.64.0.1',
    '::1',
    '::ffff:127.0.0.1',
    'fe80::1',
    '2001:db8::1',
    '168.63.129.16',
  ])
    assert.equal(publicAddress(address), false, address)
  assert.equal(publicAddress('2606:4700:4700::1111'), true)
  await assert.rejects(
    pinnedTransport({ lookup: async () => mixed, openRequest: () => assert.fail('unexpected socket') })(
      rootFeed,
    ),
    /mạng/,
  )
  for (const headers of [
    { 'content-length': String(FEED_BYTES + 1) },
    { 'content-encoding': 'gzip' },
  ]) {
    const body = response([], 200, headers)
    await assert.rejects(
      pinnedTransport({ lookup: publicDns, openRequest: async () => body })(rootFeed),
      (e) => e.status === 502,
    )
    assert.ok(body.destroyed)
  }
  const redirected = pinnedTransport({
    lookup: publicDns,
    openRequest: async () => response([], 302, { location: rootFeed }),
  })
  await assert.rejects(redirected(rootFeed), /chuyển hướng/)
  const g = (chunks) => async (url) => ({ url, mime: 'text/xml', body: Readable.from(chunks) })
  await assert.rejects(
    readPublisherFeed(rootFeed, { get: g([Buffer.alloc(FEED_BYTES), 'x']) }),
    (e) => e.status === 413,
  )
  await assert.rejects(readPublisherFeed(rootFeed, { get: g([]) }), (e) => e.status === 502)
})

test('original download streams into an exclusive file, checks signature, and removes only its own partial file', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'kenh-source-media-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const destination = join(directory, 'asset')
  const png = Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001', 'hex')
  const opts = {
    url: 'https://feed.example.org/asset',
    destination,
    maxBytes: 64,
    allowedHosts: ['feed.example.org'],
    expectedMime: 'image/png',
  }
  for (const [body, mime] of [
    [[Buffer.alloc(100)], 'image/png'],
    [[png], 'text/html'],
    [['<html>pretending to be an image</html>'], 'image/png'],
    [[png.subarray(0, 3)], 'image/png'],
  ]) {
    await assert.rejects(downloadPublisherMedia({ ...opts, get: fileGet(body, mime) }))
    assert.deepEqual(await readdir(directory), [])
  }
  await assert.rejects(
    downloadPublisherMedia({
      ...opts,
      url: 'https://unknown.example.org/file',
      get: () => assert.fail('unexpected request'),
    }),
    /Host/,
  )
  assert.deepEqual(
    await downloadPublisherMedia({ ...opts, get: fileGet([png.subarray(0, 2), png.subarray(2)]) }),
    { mime: 'image/png', size: png.length },
  )
  assert.deepEqual(await readFile(destination), png)
  await writeFile(destination, 'keep')
  await assert.rejects(
    downloadPublisherMedia({ ...opts, get: fileGet([png]) }),
    (e) => e.code === 'EEXIST',
  )
  assert.equal(await readFile(destination, 'utf8'), 'keep')
})

test('regional trends keep distinct terms with a common feed URL, volume and related source', async () => {
  const rss = (name, score) =>
    '<item><title>' +
    name +
    '</title><ht:approx_traffic>' +
    score +
    '</ht:approx_traffic><link>https://trends.google.com/trending/rss?geo=VN</link><pubDate>Sat, 28 Nov 2026 06:10:00 GMT</pubDate><ht:news_item><ht:news_item_title>Coverage: ' +
    name +
    '</ht:news_item_title><ht:news_item_url>https://publisher.example/' +
    name +
    '</ht:news_item_url></ht:news_item></item>'
  const data = await acquireSource({
    source: src('google_trends', 'vn', { order: 'hot' }),
    readFeed: async (url) => {
      assert.match(url, /geo=VN$/)
      return {
        url,
        text: '<rss><channel>' + rss('alpha', '200+') + rss('beta', '2K+') + '</channel></rss>',
      }
    },
  })
  assert.equal(data.length, 2)
  assert.equal(data[0].score, 2000)
  assert.equal(data[0].url, 'https://publisher.example/beta')
  assert.match(data[0].body, /Coverage: beta/)
  assert.notEqual(data[1].externalId, data[0].externalId)
})
