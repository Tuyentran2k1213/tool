import { nativeApi, bearer, requireSecret } from './provider-read.mjs'
import { parsePostLink, platformOf } from './conversation-links.mjs'
import { normalizeRows } from './rows.mjs'
import { sourceError } from './network.mjs'
import { TIME } from '../policy.mjs'
import { commentLimit } from './thread-script.mjs'

const max = commentLimit.candidates,
  pages = 4
export const googleHeaders = (s) =>
  s.accessToken ? bearer(requireSecret(s.accessToken)) : { 'X-Goog-Api-Key': requireSecret(s.apiKey) }
const redditReader = (fetchImpl, s) =>
  nativeApi(
    fetchImpl,
    'https://oauth.reddit.com/',
    { ...bearer(requireSecret(s.accessToken)), 'User-Agent': 'web:kenh.studio:1.0 (content planning)' },
    { listing: true },
  )
const cleanReddit = (t) => (typeof t === 'string' && !['[removed]', '[deleted]'].includes(t) ? t : '')
export async function redditSource(source, secrets, fetchImpl) {
  const read = redditReader(fetchImpl, secrets),
    hot = source.type === 'reddit_hot'
  const result = hot
    ? await read('r/' + source.locator + '/hot', { limit: source.settings.limit, raw_json: 1 })
    : await read('api/info', { id: 't3_' + parsePostLink(source.locator, 'reddit').id, raw_json: 1 })
  const rows = (result.data?.children ?? [])
    .filter((r) => r.kind === 't3' && !r.data.removed_by_category && (!hot || !r.data.stickied))
    .map(({ data: p }) => ({
      externalId: p.id,
      title: p.title,
      body: [p.title, cleanReddit(p.selftext)].filter(Boolean).join('\n'),
      publishedAt: new Date(p.created_utc * TIME.second).toISOString(),
      url: 'https://www.reddit.com' + p.permalink,
      score: p.score,
    }))
  return normalizeRows(rows, source.settings, hot)
}
export async function tiktokLink(source, _secrets, fetchImpl) {
  const link = parsePostLink(source.locator, 'tiktok')
  const p = await nativeApi(fetchImpl, 'https://www.tiktok.com/')('oembed', { url: link.url })
  if (!p.title) sourceError('Không đọc được mô tả video TikTok từ liên kết.')
  return normalizeRows(
    [{ externalId: link.id, title: p.title, body: p.title, url: link.url }],
    source.settings,
  )
}
const row = (id, text, score, author) => ({
  id,
  text,
  score: Number.isSafeInteger(score) ? score : undefined,
  author,
})
export async function readSocialReplies(source, id, secrets, fetchImpl, signal, order) {
  const platform = platformOf(source.type)
  const request = (url, opts) =>
    fetchImpl(url, { ...opts, signal: signal ? AbortSignal.any([opts.signal, signal]) : opts.signal })
  if (
    !(
      platform === 'youtube'
        ? /^[\w-]{11}$/
        : platform === 'reddit'
          ? /^[a-z0-9]{1,16}$/i
          : platform === 'facebook'
            ? /^\d+(?:_\d+)?$/
            : /^\d{1,24}$/
    ).test(id)
  )
    sourceError('ID mục nguồn không hợp lệ để đọc bình luận.')
  switch (platform) {
    case 'youtube': {
      const r = await nativeApi(
        request,
        'https://www.googleapis.com/youtube/v3/',
        googleHeaders(secrets),
      )('commentThreads', {
        part: 'snippet',
        videoId: id,
        maxResults: max,
        textFormat: 'plainText',
        order: order === 'reactions' ? 'relevance' : 'time',
      })
      return (r.items || [])
        .map((t) => t.snippet?.topLevelComment)
        .filter(Boolean)
        .map((c) => row(c.id, c.snippet.textDisplay, c.snippet.likeCount, c.snippet.authorDisplayName))
    }
    case 'reddit': {
      const r = await redditReader(request, secrets)('comments/' + id, {
        sort: order === 'reactions' ? 'top' : 'new',
        limit: max,
        depth: 1,
        raw_json: 1,
      })
      return (r[1]?.data?.children || [])
        .filter((c) => c.kind === 't1' && c.data.parent_id === 't3_' + id)
        .map(({ data: c }) =>
          row(c.id, cleanReddit(c.body), c.score_hidden ? undefined : c.score, c.author),
        )
    }
    case 'x': {
      const read = nativeApi(
        request,
        'https://api.x.com/2/',
        bearer(requireSecret(secrets.bearerToken, secrets.accessToken)),
      )
      const root = (await read('tweets/' + id, { 'tweet.fields': 'conversation_id' })).data
        ?.conversation_id
      if (!/^\d+$/.test(root ?? '')) sourceError('Không đọc được cuộc trò chuyện gốc trên X.')
      const r = await read('tweets/search/recent', {
        query: 'conversation_id:' + root + ' is:reply',
        max_results: max,
        'tweet.fields': 'referenced_tweets,public_metrics,author_id',
        expansions: 'author_id',
        'user.fields': 'username',
      })
      const names = new Map((r.includes?.users || []).map((u) => [u.id, u.username]))
      return (r.data || [])
        .filter((p) => p.referenced_tweets?.some((t) => t.type === 'replied_to' && t.id === id))
        .map((p) => row(p.id, p.text, p.public_metrics?.like_count, names.get(p.author_id)))
    }
    case 'facebook': {
      const read = nativeApi(
        request,
        'https://graph.facebook.com/' + source.settings.apiVersion + '/',
        bearer(requireSecret(secrets.accessToken)),
      )
      const r = await read(id + '/comments', {
        fields: 'id,message,like_count,from',
        filter: 'toplevel',
        order: 'reverse_chronological',
        limit: max,
      })
      return (r.data || []).map((p) => row(p.id, p.message, p.like_count, p.from?.name))
    }
    case 'tiktok': {
      if (!source.settings.businessId || !secrets.businessToken)
        sourceError(
          'Nhập Business ID và Business Access Token được quyền đọc bình luận video này, hoặc chọn nhập nguyên văn.',
        )
      const read = nativeApi(request, 'https://business-api.tiktok.com/open_api/v1.3/', {
        'Access-Token': requireSecret(secrets.businessToken),
      })
      let cursor
      const result = []
      for (let i = 0; i < pages && result.length < max; i++) {
        const r = await read('business/comment/list/', {
          business_id: source.settings.businessId,
          video_id: id,
          cursor,
        })
        if (r.code !== 0) sourceError('TikTok Business từ chối đọc bình luận của video.', 502)
        result.push(
          ...(r.data?.comments || [])
            .filter((c) => c.status === 'PUBLIC')
            .map((c) => row(c.comment_id, c.text, c.likes, c.username)),
        )
        if (!r.data?.has_more || r.data.cursor == null || cursor === r.data.cursor) break
        cursor = r.data.cursor
      }
      return result.slice(0, max)
    }
    default:
      sourceError('Nguồn chưa hỗ trợ đọc bình luận.')
  }
}
