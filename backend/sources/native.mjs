import { FEED_BYTES, sourceError } from './network.mjs'
import { normalizeRows } from './rows.mjs'
import { TIME } from '../policy.mjs'
const MAX_EPOCH_SECONDS = 1e12
const X_ID_PREFIX = 'id:'
const API_TIMEOUT = 20_000
const TIKTOK_MAX = 20
const X_MAX = 100
const SAMPLE = 50
const jsonHeaders = { 'Content-Type': 'application/json' }
const bearer = (token) => ({ Authorization: 'Bearer ' + token })
const scoreOf = (values) =>
  values.reduce((sum, n) => sum + (Number.isFinite(Number(n)) ? Number(n) : 0), 0)
const epoch = (value) =>
  Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) < MAX_EPOCH_SECONDS
    ? new Date(Number(value) * TIME.second).toISOString()
    : null
function requireSecret(...values) {
  const key = values.find((v) => typeof v === 'string' && v.trim())
  if (!key) sourceError('Chưa lưu khóa hoặc token đọc cho nguồn này.')
  return key.trim()
}
function nativeApi(fetchImpl, base, headers = {}) {
  return async function read(path, params = {}, body) {
    const url = new URL(path, base)
    if (url.origin !== new URL(base).origin) sourceError('Endpoint không thuộc nhà cung cấp.')
    for (const [key, value] of Object.entries(params))
      if (value != null) url.searchParams.set(key, String(value))
    let res
    try {
      res = await fetchImpl(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? headers : { ...jsonHeaders, ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(API_TIMEOUT),
      })
    } catch {
      sourceError('Không kết nối được API nguồn.', 502)
    }
    if (!res.ok || Number(res.headers.get('content-length')) > FEED_BYTES) {
      await res.body?.cancel().catch(() => {})
      sourceError('API nguồn từ chối yêu cầu hoặc phản hồi quá lớn (HTTP ' + res.status + ').', 502)
    }
    const chunks = []
    let size = 0
    try {
      for await (const chunk of res.body) {
        size += chunk.length
        if (size > FEED_BYTES) sourceError('Phản hồi API vượt giới hạn.', 502)
        chunks.push(Buffer.from(chunk))
      }
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        sourceError('API nguồn trả về phản hồi không hợp lệ.', 502)
      return parsed
    } catch (e) {
      if (e.status) throw e
      sourceError('API nguồn trả về phản hồi không hợp lệ.', 502)
    }
  }
}
async function youtube(source, secrets, fetchImpl) {
  const { type, locator, settings: s } = source
  const headers = secrets.accessToken
    ? bearer(requireSecret(secrets.accessToken))
    : { 'X-Goog-Api-Key': requireSecret(secrets.apiKey) }
  const read = nativeApi(fetchImpl, 'https://www.googleapis.com/youtube/v3/', headers)
  const size = s.order === 'hot' ? SAMPLE : s.limit
  let rows
  if (type === 'youtube_popular') {
    const result = await read('videos', {
      part: 'snippet,statistics',
      chart: 'mostPopular',
      regionCode: locator,
      maxResults: s.limit,
    })
    rows = result.items || []
  } else {
    let ids
    if (type === 'youtube_search') {
      const found = await read('search', {
        part: 'snippet',
        type: 'video',
        q: locator,
        maxResults: s.limit,
        publishedAfter: new Date(Date.now() - s.windowDays * TIME.day).toISOString(),
        order: s.order === 'hot' ? 'viewCount' : 'date',
        regionCode: s.regionCode,
      })
      ids = (found.items || []).map((v) => v.id?.videoId)
    } else {
      const profile = await read('channels', {
        part: 'contentDetails',
        [locator.startsWith('@') ? 'forHandle' : 'id']: locator,
      })
      const playlist = profile.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
      if (!playlist) sourceError('Không tìm thấy playlist uploads của kênh.', 404)
      const found = await read('playlistItems', {
        part: 'contentDetails',
        playlistId: playlist,
        maxResults: size,
      })
      ids = (found.items || []).map((i) => i.contentDetails?.videoId)
    }
    ids = ids.filter((id) => typeof id === 'string' && /^[\w-]+$/.test(id)).slice(0, SAMPLE)
    if (!ids.length) return []
    const result = await read('videos', { part: 'snippet,statistics', id: ids.join(',') })
    rows = result.items || []
  }
  return normalizeRows(
    rows.map((v) => ({
      externalId: v.id,
      title: v.snippet?.title,
      body: v.snippet?.description,
      publishedAt: v.snippet?.publishedAt,
      url: 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.id),
      score: v.statistics?.viewCount,
      imageUrl: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url,
    })),
    s,
    type === 'youtube_popular',
  )
}
async function x(source, secrets, fetchImpl) {
  const { type, locator, settings: s } = source,
    read = nativeApi(
      fetchImpl,
      'https://api.x.com/2/',
      bearer(requireSecret(secrets.bearerToken, secrets.accessToken)),
    )
  const params = {
    'tweet.fields': 'id,text,created_at,public_metrics',
    max_results: Math.min(X_MAX, Math.max(10, s.order === 'hot' ? SAMPLE : s.limit)),
  }
  let found
  if (type === 'x_search') found = await read('tweets/search/recent', { ...params, query: locator })
  else {
    const resolved = locator.startsWith(X_ID_PREFIX)
      ? locator.slice(X_ID_PREFIX.length)
      : (await read('users/by/username/' + encodeURIComponent(locator.replace(/^@/, '')))).data?.id
    if (!/^\d+$/.test(resolved || '')) sourceError('Không tìm thấy tài khoản X.', 404)
    found = await read('users/' + resolved + '/tweets', { ...params, exclude: 'retweets,replies' })
  }
  if (found.errors?.length && !found.data) sourceError('X không cho phép đọc kết quả yêu cầu.', 502)
  return normalizeRows(
    (found.data || []).map((v) => ({
      externalId: v.id,
      body: v.text,
      url: 'https://x.com/i/web/status/' + encodeURIComponent(v.id),
      publishedAt: v.created_at,
      score: scoreOf([
        v.public_metrics?.like_count,
        v.public_metrics?.reply_count,
        v.public_metrics?.retweet_count,
        v.public_metrics?.quote_count,
      ]),
    })),
    s,
  )
}
async function facebook({ locator, settings: s }, secrets, fetchImpl) {
  const read = nativeApi(
    fetchImpl,
    'https://graph.facebook.com/' + s.apiVersion + '/',
    bearer(requireSecret(secrets.accessToken)),
  )
  const metrics =
    s.order === 'hot' ? ',reactions.limit(0).summary(true),comments.limit(0).summary(true),shares' : ''
  const found = await read(locator + '/published_posts', {
    fields: 'id,message,story,created_time,permalink_url,full_picture' + metrics,
    limit: s.order === 'hot' ? SAMPLE : s.limit,
  })
  return normalizeRows(
    (found.data || []).map((p) => ({
      externalId: p.id,
      body: p.message || p.story,
      title: p.message || p.story || 'Bài trên Facebook Page',
      url: p.permalink_url,
      publishedAt: p.created_time,
      imageUrl: p.full_picture,
      score: metrics
        ? scoreOf([
            p.reactions?.summary?.total_count,
            p.comments?.summary?.total_count,
            p.shares?.count,
          ])
        : undefined,
    })),
    s,
  )
}
export async function readThreadReplies(id, token, fetchImpl, signal) {
  if (!/^\d{1,32}$/.test(id)) sourceError('ID bài Threads không hợp lệ.')
  const read = nativeApi(
    (url, opts) => fetchImpl(url, { ...opts, signal: AbortSignal.any([opts.signal, signal]) }),
    'https://graph.threads.net/v1.0/',
    bearer(requireSecret(token)),
  )
  const rows = [],
    cursors = new Set(),
    pageLimit = 4,
    pageSize = 25
  let after
  for (let page = 0; page < pageLimit; page++) {
    const result = await read(id + '/replies', {
      fields: 'id,text,timestamp',
      reverse: true,
      limit: pageSize,
      after,
    })
    rows.push(...(result.data || []).map(({ id, text }) => ({ id, text })))
    after = result.paging?.cursors?.after
    if (!result.paging?.next || !after || cursors.has(after)) break
    cursors.add(after)
  }
  return rows
}
async function threads({ type, locator, settings: s }, secrets, fetchImpl) {
  const read = nativeApi(
    fetchImpl,
    'https://graph.threads.net/v1.0/',
    bearer(requireSecret(secrets.accessToken)),
  )
  const params = { fields: 'id,text,permalink,timestamp,media_type,thumbnail_url', limit: s.limit }
  let result
  if (type === 'threads_search')
    result = await read('keyword_search', {
      ...params,
      q: locator,
      search_type: s.order === 'hot' ? 'TOP' : 'RECENT',
    })
  else if (type === 'threads_post') result = { data: [await read(locator, { fields: params.fields })] }
  else
    result =
      locator === 'me'
        ? await read('me/threads', params)
        : await read('profile_posts', { ...params, username: locator.replace(/^@/, '') })
  return normalizeRows(
    (result.data || []).map((p) => ({
      externalId: p.id,
      title: p.text || 'Bài trên Threads',
      body: p.text,
      url: p.permalink,
      publishedAt: p.timestamp,
      imageUrl: p.thumbnail_url,
    })),
    s,
    type === 'threads_search' && s.order === 'hot',
  )
}
async function tiktok({ locator, settings: s }, secrets, fetchImpl) {
  const read = nativeApi(
    fetchImpl,
    'https://open.tiktokapis.com/v2/',
    bearer(requireSecret(secrets.accessToken)),
  )
  if (locator !== 'me') {
    const me = await read('user/info/', { fields: 'open_id' })
    if (me.data?.user?.open_id !== locator) sourceError('Token không khớp với Open ID TikTok.')
  }
  const found = await read(
    'video/list/',
    { fields: 'id,title,video_description,create_time,cover_image_url,share_url,view_count' },
    { max_count: Math.min(TIKTOK_MAX, s.order === 'hot' ? TIKTOK_MAX : s.limit) },
  )
  if (found.error?.code !== 'ok') sourceError('TikTok không cho phép đọc danh sách video.', 502)
  return normalizeRows(
    (found.data?.videos || []).map((v) => ({
      externalId: v.id,
      title: v.title || v.video_description || 'Video trên TikTok',
      body: v.video_description,
      url: v.share_url,
      publishedAt: epoch(v.create_time),
      imageUrl: v.cover_image_url,
      score: v.view_count,
    })),
    s,
  )
}
async function douyin({ locator, settings: s }, secrets, fetchImpl) {
  const read = nativeApi(fetchImpl, 'https://open.douyin.com/api/apps/v1/video/', {
    'access-token': requireSecret(secrets.accessToken),
  })
  const result = await read('query/', { open_id: locator }, { item_ids: s.itemIds })
  if (result.err_no !== 0 || result.data?.extra?.error_code)
    sourceError('Douyin không cho phép đọc tập video này.', 502)
  return normalizeRows(
    (result.data?.data?.list || [])
      .filter((v) => Number(v.create_time) > 0)
      .map((v) => ({
        externalId: v.item_id,
        title: v.title,
        body: v.title,
        publishedAt: epoch(v.create_time),
        url: v.share_url,
        imageUrl: v.cover,
        score: v.statistics?.play_count,
      })),
    s,
  )
}
export const nativeSources = {
  youtube_channel: youtube,
  youtube_search: youtube,
  youtube_popular: youtube,
  x_account: x,
  x_search: x,
  facebook_page: facebook,
  threads_account: threads,
  threads_search: threads,
  threads_post: threads,
  tiktok_account: tiktok,
  douyin_items: douyin,
}
