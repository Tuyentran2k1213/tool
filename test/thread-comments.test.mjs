import test from 'node:test'
import assert from 'node:assert/strict'
import { commentBlocks } from '../backend/sources/thread-script.mjs'
import { narration, narrationTimeline } from '../media-worker/comment-timing.mjs'
import { acquireSource } from '../backend/sources/index.mjs'
import { readThreadReplies } from '../backend/sources/native.mjs'

test('pinned ID fetches only the requested post and preserves exact body and original date', async () => {
  const rows = await acquireSource({
    source: { type: 'threads_post', locator: '123' },
    secrets: { accessToken: 'test' },
    fetchImpl: async (url) => {
      assert.equal(url.pathname, '/v1.0/123')
      return Response.json({ id: '123', text: 'Có thật không?', timestamp: '2020-04-05T06:00:00Z' })
    },
  })
  assert.equal(rows[0].body, 'Có thật không?')
  assert.equal(rows[0].publishedAt, '2020-04-05T06:00:00.000Z')
})
test('paged Threads replies keep token on the official host and stop on a repeated cursor', async () => {
  let requests = 0
  const rows = await readThreadReplies(
    '123',
    'test',
    async (url, opts) => {
      assert.equal(url.origin, 'https://graph.threads.net')
      assert.equal(url.pathname, '/v1.0/123/replies')
      assert.equal(url.searchParams.get('after'), requests ? 'cursor' : null)
      assert.equal(opts.redirect, 'error')
      requests++
      return Response.json({
        data: [{ id: String(requests), text: 'Phản hồi ' + requests }],
        paging: { next: 'https://other.example/', cursors: { after: 'cursor' } },
      })
    },
    new AbortController().signal,
  )
  assert.equal(rows.length, 2)
  await assert.rejects(
    readThreadReplies('../bad', 'test', () => assert.fail(), new AbortController().signal),
  )
})
test('10 or 20 distinct replies, real reactions including zero, and measured speech timing', () => {
  const replies = Array.from({ length: 25 }, (_, i) => ({
    id: String(i),
    text: 'Câu ' + i + '?',
    score: i,
  }))
  for (const limit of [10, 20]) {
    const blocks = commentBlocks('Bạn thấy sao?', replies, limit, 'reactions')
    assert.equal(blocks.length, limit + 1)
    assert.equal(blocks[1], 'Câu 24?')
    assert.equal(blocks.at(-1), 'Câu ' + (25 - limit) + '?')
  }
  assert.deepEqual(
    commentBlocks('Chủ đề', [{ text: 'Hay!', score: 0 }, { text: 'Khác' }], 10, 'reactions'),
    ['Chủ đề', 'Hay!'],
  )
  assert.throws(() => commentBlocks('Chủ đề', [{ text: 'Hay!' }], 10, 'reactions'))
  const blocks = ['Hôm nay bạn chơi gì? Mình đang chọn.', 'Thật à?']
  const phrases = narration(blocks)
  assert.equal(phrases.map((p) => p.text).join(' '), blocks.join(' '))
  const cues = narrationTimeline(phrases, [1.5, 2, 3])
  assert.ok(cues[1].start - cues[0].end > 0.4)
  assert.ok(cues[2].start - cues[1].end > 0.7)
  assert.ok(Math.abs(cues[2].end - cues[2].start - 3) < 1e-7)
})
