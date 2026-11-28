import { createHmac, timingSafeEqual } from 'node:crypto'

const signature = (secret, message) =>
  'sha256=' + createHmac('sha256', secret).update(message).digest('base64')
const hasSecret = (secret) => typeof secret === 'string' && secret.length > 0
const isId = (value) => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)

export function xChallenge(secret, token) {
  // A public CRC endpoint must never sign a JSON event supplied as a token.
  if (!hasSecret(secret) || typeof token !== 'string' || !/^[A-Za-z0-9_+/=.~-]{1,512}$/.test(token))
    return null
  return { response_token: signature(secret, token) }
}

export function verifyXSignature(secret, bytes, headerValue) {
  if (!hasSecret(secret) || !(bytes instanceof Uint8Array) || typeof headerValue !== 'string')
    return false
  const expected = Buffer.from(signature(secret, bytes))
  const supplied = Buffer.from(headerValue)
  return expected.length === supplied.length && timingSafeEqual(expected, supplied)
}

export function xPostEvents(envelope) {
  const event = envelope?.data
  const post = event?.payload
  if (
    event?.event_type !== 'post.create' ||
    !isId(post?.id) ||
    !isId(post.author_id) ||
    event.filter?.user_id !== post.author_id ||
    post.in_reply_to_tweet_id ||
    post.in_reply_to_user_id ||
    (Array.isArray(post.referenced_tweets) &&
      post.referenced_tweets.some((ref) => ['replied_to', 'retweeted'].includes(ref?.type)))
  )
    return []
  const author = Array.isArray(event.includes?.users)
    ? event.includes.users.find((user) => user?.id === post.author_id)
    : null
  if (author?.protected === true) return []
  const username =
    typeof author?.username === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(author.username)
      ? author.username
      : null
  const text = post.note_tweet?.text || post.text
  if (typeof text !== 'string' || !text.trim()) return []
  const created = typeof post.created_at === 'string' ? Date.parse(post.created_at) : NaN
  return [
    {
      authorId: post.author_id,
      username,
      postId: post.id,
      text,
      createdAt: Number.isFinite(created) ? new Date(created).toISOString() : null,
      url: 'https://x.com/i/web/status/' + post.id,
    },
  ]
}
