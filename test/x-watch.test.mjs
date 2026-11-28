import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { verifyXSignature, xChallenge, xPostEvents } from '../backend/automation/x-watch.mjs'

const secret = 'fixture-secret'
const authorId = '1111111111111111111'
const postId = '2080761390344937796'
function envelope() {
  return {
    data: {
      event_uuid: '2080761390344937798',
      event_type: 'post.create',
      filter: { user_id: authorId },
      payload: { id: postId, author_id: authorId, text: 'Bài mới', created_at: '2026-07-24T21:05:48Z' },
      includes: {
        users: [
          { id: '42', username: 'Other' },
          { id: authorId, username: 'Example' },
        ],
      },
    },
  }
}

test('X CRC signs opaque tokens with the app secret and rejects structured messages', () => {
  assert.deepEqual(xChallenge(secret, 'challenge_string'), {
    response_token: 'sha256=1rSbIwRP64ZnKR7FxKalv5CHV00AOZ1FizS6w1u6+Xc=',
  })
  for (const token of [JSON.stringify(envelope()), '', null, ['abc']]) {
    assert.equal(xChallenge(secret, token), null)
  }
  assert.equal(xChallenge('', 'challenge_string'), null)
})

test('X delivery authentication covers original UTF-8 bytes, including whitespace', () => {
  const bytes = Buffer.from(JSON.stringify(envelope(), null, 2))
  const header = 'sha256=' + createHmac('sha256', secret).update(bytes).digest('base64')
  assert.equal(verifyXSignature(secret, bytes, header), true)
  assert.equal(verifyXSignature(secret, Buffer.from(JSON.stringify(envelope())), header), false)
  assert.equal(verifyXSignature('another-app', bytes, header), false)
  for (const invalid of [null, [header], '', header + ' ']) {
    assert.equal(verifyXSignature(secret, bytes, invalid), false)
  }
  assert.equal(verifyXSignature(secret, envelope(), header), false)
})

test('X extracts one authored post, prefers full text and does not guess a missing handle', () => {
  const payload = envelope()
  assert.deepEqual(xPostEvents(payload), [
    {
      authorId,
      postId,
      username: 'Example',
      text: 'Bài mới',
      createdAt: '2026-07-24T21:05:48.000Z',
      url: 'https://x.com/i/web/status/' + postId,
    },
  ])
  payload.data.payload.note_tweet = { text: 'Bài dài đầy đủ' }
  payload.data.payload.referenced_tweets = [{ type: 'quoted', id: '90' }]
  delete payload.data.includes
  const [post] = xPostEvents(payload)
  assert.equal(post.username, null)
  assert.equal(post.text, 'Bài dài đầy đủ')
})

test('X ignores unrelated notifications, mismatched author IDs, reposts, and replies', () => {
  for (const modify of [
    (e) => {
      e.event_type = 'post.reply.create'
    },
    (e) => {
      e.filter.user_id = '42'
    },
    (e) => {
      e.payload.author_id = Number(authorId)
    },
    (e) => {
      e.payload.id = '../42'
    },
    (e) => {
      e.payload.in_reply_to_tweet_id = '23'
    },
    (e) => {
      e.payload.referenced_tweets = [{ type: 'retweeted', id: '42' }]
    },
    (e) => {
      e.includes.users[1].protected = true
    },
  ]) {
    const payload = envelope()
    modify(payload.data)
    assert.deepEqual(xPostEvents(payload), [])
  }
  for (const payload of [null, {}, { data: { event_type: 'post.create' } }]) {
    assert.deepEqual(xPostEvents(payload), [])
  }
})
