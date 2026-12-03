import { setTimeout as wait } from 'node:timers/promises'
import { TIME, LIMIT } from '../policy.mjs'
import { parsePostLink } from './conversation-links.mjs'
import { readPublisherFeed, sourceError } from './network.mjs'
import { jsonItems } from './publisher.mjs'
import { normalizeRows, hasScore } from './rows.mjs'
import { nativeApi, requireSecret } from './provider-read.mjs'
import { commentLimit } from './thread-script.mjs'

export const threadsFeed = 'threads_feed'
const provider = 'https://api.infominer.io/api/v2/threads/'
const gatewayTimeout = 504
const scrollLimit = 5,
  pollInterval = 15000,
  pollLimit = 16,
  pageLimit = 1000
export function hasRankedThreads(source) {
  return (
    source.type === threadsFeed ||
    (['threads_account', 'threads_search'].includes(source.type) &&
      !(source.type === 'threads_account' && source.locator === 'me') &&
      source.secretKeys.includes('infominerKey'))
  )
}
function threadLink(url) {
  try {
    return parsePostLink(url, 'threads')
  } catch {
    return null
  }
}
function likes(value) {
  return hasScore(value) && Number.isSafeInteger(Number(value)) ? Number(value) : undefined
}
function reply(id, text, author, score, url, screenshotUrl) {
  if (typeof text !== 'string' || !text.trim() || text.length > commentLimit.text) return []
  return [
    {
      id: String(id ?? '').slice(0, 128),
      text: text.trim(),
      author: String(author ?? '').slice(0, 100),
      score: likes(score),
      ...(threadLink(url) ? { url: threadLink(url).url } : {}),
      ...(typeof screenshotUrl === 'string' && screenshotUrl.length <= LIMIT.urlLength
        ? { screenshotUrl }
        : {}),
    },
  ]
}
export async function readThreadsFeed(source, secrets, read = readPublisherFeed, signal) {
  const response = await read(source.locator, { token: secrets.feedToken || '', signal })
  const details = new Map()
  const rows = jsonItems(response.text).flatMap((item) => {
    const link = threadLink(item.url)
    if (!link || details.has(link.id) || !hasScore(item.score ?? item.likes)) return []
    const replies = Array.isArray(item.replies) ? item.replies : []
    details.set(link.id, {
      ...(typeof item.topicKey === 'string' ? { topicKey: item.topicKey.slice(0, 200) } : {}),
      ...(typeof item.screenshotUrl === 'string' && item.screenshotUrl.length <= LIMIT.urlLength
        ? { screenshotUrl: item.screenshotUrl }
        : {}),
      rankedReplies: replies
        .slice(0, pageLimit)
        .flatMap((r) => (r ? reply(r.id, r.text, r.author, r.likes, r.url, r.screenshotUrl) : [])),
    })
    return [
      {
        externalId: link.id,
        url: link.url,
        title: item.title,
        body: item.body || item.text,
        publishedAt: item.publishedAt,
        score: item.score ?? item.likes,
      },
    ]
  })
  return normalizeRows(rows, source.settings).map((row) => ({
    ...row,
    ...details.get(row.externalId),
  }))
}
async function task(kind, body, key, fetchImpl, signal) {
  const read = nativeApi(
    (url, init) =>
      fetchImpl(url, {
        ...init,
        signal: signal ? AbortSignal.any([init.signal, signal]) : init.signal,
      }),
    provider,
    { 'auth-header': requireSecret(key) },
  )
  const path = kind + '/task'
  const created = await read(path, {}, { ...body, max_scroll: scrollLimit })
  if (typeof created.id !== 'string' || !/^[\w-]{1,128}$/.test(created.id))
    sourceError('InfoMiner chưa trả mã tác vụ.', 502)
  for (let i = 0; i < pollLimit; i++) {
    if (i) await wait(pollInterval, undefined, { signal })
    const result = await read(path + '/' + created.id, { page: 1, per_page: pageLimit })
    const status = result.status || result.task?.status
    if (status === 'DONE' && !result.partial && !result.timed_out && Array.isArray(result.data))
      return result.data.slice(0, pageLimit)
    if (!['INIT', 'RUNNING'].includes(status))
      sourceError(
        'InfoMiner chưa hoàn tất việc lấy dữ liệu. Kiểm tra hạn mức hoặc trạng thái nguồn.',
        502,
      )
  }
  sourceError('Hết thời gian chờ InfoMiner hoàn tất lấy dữ liệu.', gatewayTimeout)
}
export async function rankedThreadPosts(source, key, fetchImpl, signal, now = Date.now()) {
  const profile = source.type === 'threads_account'
  const date = (t) => new Date(t).toISOString().slice(0, 10)
  const rows = await task(
    profile ? 'users' : 'search',
    {
      ...(profile ? { author_id: source.locator } : { keyword: source.locator }),
      start_date: date(now - (source.settings.windowDays || 1) * TIME.day),
      end_date: date(now),
    },
    key,
    fetchImpl,
    signal,
  )
  return normalizeRows(
    rows.flatMap((p) => {
      const link = threadLink(p?.url),
        score = likes(p?.like_count)
      const timestamp = Number(p?.tm)
      if (
        !link ||
        p.is_reply ||
        score === undefined ||
        !Number.isSafeInteger(timestamp) ||
        timestamp <= 0 ||
        !Number.isFinite(new Date(timestamp * TIME.second).getTime())
      )
        return []
      return [
        {
          externalId: link.id,
          url: link.url,
          body: p.content,
          score,
          publishedAt: new Date(timestamp * TIME.second).toISOString(),
        },
      ]
    }),
    source.settings,
  )
}
export async function rankedThreadReplies(url, key, fetchImpl, signal) {
  const link = parsePostLink(url, 'threads')
  const rows = await task('pushs', { post_url: link.url }, key, fetchImpl, signal)
  return rows.flatMap((r) =>
    r?.is_reply === true && Number(r.reply_level) === 1 && threadLink(r.post_url)?.id === link.id
      ? reply(r.comment_id, r.content, r.author, r.like_count, r.url)
      : [],
  )
}
