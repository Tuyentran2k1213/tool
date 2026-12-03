import test from 'node:test'
import assert from 'node:assert/strict'
import { acquireSource } from '../backend/sources/index.mjs'
import {
  rankedThreadPosts,
  rankedThreadReplies,
  hasRankedThreads,
} from '../backend/sources/ranked-threads.mjs'
import { qualifyingThreads } from '../backend/automation/daily-threads.mjs'
const url = 'https://www.threads.com/@sample/post/ABC'
const source = { type: 'threads_search', locator: 'GTA', settings: { order: 'hot', limit: 10 } }
function provider(rows, calls) {
  return async (u, init) => {
    assert.equal(u.origin, 'https://api.infominer.io')
    assert.equal(init.headers['auth-header'], 'test-key')
    assert.equal(init.redirect, 'error')
    calls.push({ path: u.pathname, body: init.body && JSON.parse(init.body) })
    return Response.json(init.method === 'POST' ? { id: 'task-id' } : { status: 'DONE', data: rows })
  }
}
test('provider uses documented fields and never mixes roots, nested replies or missing likes', async () => {
  const calls = [],
    now = Date.parse('2026-12-03T10:00:00Z'),
    tm = now / 1000
  const posts = [
    { url, tm, content: 'Đua xe?', like_count: 12 },
    { url: 'https://x.com/example/status/2', tm, content: 'Sai', like_count: 123 },
  ]
  const key = 'test-key'
  for (const type of ['threads_search', 'threads_account']) {
    const rows = await rankedThreadPosts(
      { ...source, type },
      key,
      provider(posts, calls),
      undefined,
      now,
    )
    assert.equal(rows[0].score, 12)
    assert.equal(rows[0].externalId, 'ABC')
    assert.equal(rows.length, 1)
  }
  assert.deepEqual(
    calls.filter((x) => x.body).map((x) => x.path),
    ['/api/v2/threads/search/task', '/api/v2/threads/users/task'],
  )
  assert.equal(calls[0].body.start_date, '2026-12-02')
  const responses = Array.from({ length: 25 }, (_, i) => ({
    is_reply: true,
    reply_level: 1,
    post_url: url,
    comment_id: String(i),
    content: 'Ý ' + i,
    like_count: i,
  }))
  const replies = await rankedThreadReplies(
    url,
    key,
    provider(
      [
        ...responses,
        { ...responses[0], reply_level: 2 },
        { ...responses[1], post_url: url + 'X' },
        posts[0],
        { ...responses[0], like_count: null, content: 'Không rõ' },
      ],
      calls,
    ),
  )
  assert.equal(replies.length, 26)
  assert.equal(replies.at(-1).score, undefined)
  assert.equal(calls.at(-2).body.post_url, 'https://threads.com/@sample/post/ABC')
  const spec = { media: { minComments: 10, commentCount: 20 } }
  const [picked] = await qualifyingThreads([{ url, body: 'Chủ đề?' }], spec, source, () => replies)
  assert.deepEqual(
    picked.rankedReplies.map((r) => r.score),
    Array.from({ length: 20 }, (_, i) => 24 - i),
  )
})
test('feed considers valid Threads posts, retries later with fresh counts and enforces a real minimum', async () => {
  const replies = Array.from({ length: 10 }, (_, i) => ({ id: i, text: 'Ý ' + i, likes: i + 1 }))
  const rows = await acquireSource({
    source: { type: 'threads_feed', locator: 'https://example.org/feed', settings: { order: 'hot' } },
    readFeed: async () => ({
      text: JSON.stringify([
        {
          url: url + 'Other',
          score: 40,
          text: 'Thiếu',
          replies: [
            ...replies.slice(0, 9),
            { text: 'Ý 1', likes: 4 },
            { text: 'Ẩn' },
            { text: 'Không tim', likes: 0 },
          ],
        },
        { url, likes: 12, text: 'Đủ', replies },
        { url, score: 11, text: 'Lặp', replies },
        { url: 'https://example.org', likes: 26, text: 'Khác', replies },
      ]),
    }),
  })
  assert.deepEqual(
    rows.map((r) => r.score),
    [40, 12],
  )
  const spec = { media: { commentCount: 20, minComments: 10 } }
  const eligible = await qualifyingThreads(rows, spec, { type: 'threads_feed' }, () =>
    assert.fail('feed already carries replies'),
  )
  assert.equal(eligible.length, 1)
  assert.equal(eligible[0].rankedReplies.length, 10)
  assert.equal(
    (await qualifyingThreads(rows.slice(0, 1), spec, { type: 'threads_feed' }, () => assert.fail()))
      .length,
    0,
  )
  assert.equal(hasRankedThreads({ ...source, secretKeys: ['accessToken'] }), false)
  assert.equal(hasRankedThreads({ ...source, secretKeys: ['infominerKey'] }), true)
  let checked = 0
  assert.deepEqual(
    await qualifyingThreads(Array(6).fill({ url, body: 'Topic' }), spec, source, () => {
      checked++
      return []
    }),
    [],
  )
  assert.equal(checked, 3)
})
