import assert from 'node:assert/strict'
import test from 'node:test'
import { acquireSource, validateSource } from '../backend/sources/index.mjs'
import { readSocialReplies } from '../backend/sources/conversations.mjs'
import { parsePostLink } from '../backend/sources/conversation-links.mjs'
import { parseReplies, selectComments } from '../backend/sources/thread-script.mjs'
import { narration } from '../media-worker/comment-timing.mjs'
const token = { accessToken: 'fixture', apiKey: 'fixture', businessToken: 'fixture' }
const cases = [
  {
    p: 'youtube',
    link: 'https://youtu.be/abcDEF123_-?si=track',
    id: 'abcDEF123_-',
    host: 'www.googleapis.com',
    post: { items: [{ id: 'abcDEF123_-', snippet: { title: 'Đầu bài' } }] },
    replies: {
      items: [
        {
          snippet: {
            topLevelComment: {
              id: 'y',
              snippet: { textDisplay: 'Hay!', likeCount: 7, authorDisplayName: 'Minh' },
            },
          },
        },
      ],
    },
  },
  {
    p: 'facebook',
    link: 'https://www.facebook.com/permalink.php?id=123&story_fbid=456',
    id: '123_456',
    host: 'graph.facebook.com',
    post: { id: '123_456', message: 'Đầu bài' },
    replies: { data: [{ id: 'c', message: 'Hay!', like_count: 7, from: { name: 'Minh' } }] },
  },
  {
    p: 'x',
    link: 'https://x.com/Test/status/111',
    id: '111',
    host: 'api.x.com',
    post: { data: { id: '111', text: 'Đầu bài' } },
    replies: {
      data: [
        { id: '333', text: 'nested', referenced_tweets: [{ type: 'replied_to', id: '44' }] },
        {
          id: '222',
          text: 'Hay!',
          author_id: '7',
          public_metrics: { like_count: 7 },
          referenced_tweets: [{ type: 'replied_to', id: '111' }],
        },
      ],
      includes: { users: [{ id: '7', username: 'Minh' }] },
    },
  },
  {
    p: 'reddit',
    link: 'https://www.reddit.com/r/games/comments/abc/story/',
    id: 'abc',
    host: 'oauth.reddit.com',
    post: {
      data: {
        children: [
          {
            kind: 't3',
            data: {
              id: 'abc',
              title: 'Đầu bài',
              created_utc: 1780000000,
              permalink: '/r/games/comments/abc',
            },
          },
        ],
      },
    },
    replies: [
      {},
      {
        data: {
          children: [
            { kind: 'more' },
            {
              kind: 't1',
              data: { id: 'r', body: 'Hay!', score: 7, author: 'Minh', parent_id: 't3_abc' },
            },
          ],
        },
      },
    ],
  },
  {
    p: 'tiktok',
    link: 'https://www.tiktok.com/@demo/video/234',
    id: '234',
    host: 'www.tiktok.com',
    post: { title: 'Đầu bài' },
    replies: {
      code: 0,
      data: {
        comments: [
          { status: 'HIDDEN', text: 'Không dùng' },
          { comment_id: 'abc', status: 'PUBLIC', text: 'Hay!', likes: 7, username: 'Minh' },
        ],
      },
    },
  },
]
for (const c of cases)
  test(
    'pasted ' + c.p + ' link resolves to topic, direct public replies and measured scores',
    async () => {
      const source = validateSource({
        type: c.p + '_link',
        locator: c.link,
        settings: { businessId: '123' },
      })
      const posts = await acquireSource({
        source,
        secrets: token,
        fetchImpl: async (url, o) => {
          assert.equal(url.hostname, c.host)
          assert.equal(o.redirect, 'error')
          return Response.json(c.post)
        },
      })
      assert.equal(posts[0].externalId, c.id)
      const rows = await readSocialReplies(
        source,
        c.id,
        token,
        async (url, opts) => {
          assert.equal(url.hostname, c.p === 'tiktok' ? 'business-api.tiktok.com' : c.host)
          assert.equal(opts.redirect, 'error')
          if (c.p === 'x' && url.pathname.endsWith('/111'))
            return Response.json({ data: { conversation_id: '111' } })
          return Response.json(c.replies)
        },
        undefined,
        'reactions',
      )
      assert.equal(rows.length, 1)
      assert.deepEqual([rows[0].text, rows[0].author, rows[0].score], ['Hay!', 'Minh', 7])
    },
  )
test('Threads permalink resolves to permitted profile post and stops at the matching shortcode', async () => {
  let reads = 0
  const rows = await acquireSource({
    source: {
      type: 'threads_link',
      locator: 'https://www.threads.com/@minh/post/target',
      settings: {},
    },
    secrets: token,
    fetchImpl: async (url) => {
      assert.equal(url.hostname, 'graph.threads.net')
      assert.equal(url.searchParams.get('username'), 'minh')
      return ++reads === 1
        ? Response.json({
            data: [],
            paging: { cursors: { after: 'next' }, next: 'https://irrelevant.example' },
          })
        : Response.json({
            data: [
              { id: '22', text: 'Đúng bài.', permalink: 'https://www.threads.net/@minh/post/target' },
            ],
          })
    },
  })
  assert.equal(reads, 2)
  assert.equal(rows[0].externalId, '22')
})
test('link validation and manual import preserve platform, attribution, speaker and quote boundaries', () => {
  for (const bad of [
    'https://x.com.evil.test/user/status/123',
    'https://x.com@localhost/user/status/123',
    'file:///tmp/movie',
  ])
    assert.throws(() => parsePostLink(bad))
  assert.throws(() => parsePostLink(cases[0].link, 'reddit'))
  const settings = validateSource({
    type: 'conversation_import',
    locator: cases[0].link,
    settings: { topic: 'Hỏi?', comments: '7 | @abc | Hay lắm! Cảm ơn.\n1 | @xyz | hay lắm! cảm ơn.' },
  })
  assert.equal(settings.locator, 'https://www.youtube.com/watch?v=abcDEF123_-')
  const rows = selectComments('Hỏi?', parseReplies(settings.settings.comments), 10, 'reactions')
  assert.deepEqual(rows, [{ text: 'Hay lắm! Cảm ơn.', score: 7, author: 'abc' }])
  assert.deepEqual(
    narration(['Hỏi?', rows[0].text, 'Đáp.']).map((r) => r.block),
    [0, 1, 1, 2],
  )
})
