import { bearer, requireSecret, nativeApi } from './provider-read.mjs'
import { sourceError } from './network.mjs'
import { googleHeaders, redditSource, tiktokLink } from './conversations.mjs'
import { parsePostLink } from './conversation-links.mjs'
import { facebookReader } from './facebook-video.mjs'
import { normalizeRows } from './rows.mjs'
import { TIME } from '../policy.mjs'
const MAX_EPOCH_SECONDS = 1e12
const X_ID_PREFIX = 'id:'
const TIKTOK_MAX = 20
const X_MAX = 100
const SAMPLE = 50
const scoreOf = (values) =>
  values.reduce((sum, n) => sum + (Number.isFinite(Number(n)) ? Number(n) : 0), 0)
const epoch = (value) =>
  Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) < MAX_EPOCH_SECONDS
    ? new Date(Number(value) * TIME.second).toISOString()
    : null
async function youtube(source, secrets, fetchImpl) {
  const { type, locator, settings: s } = source
  const headers = googleHeaders(secrets)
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
    if (type === 'youtube_link') ids = [parsePostLink(locator, 'youtube').id]
    else if (type === 'youtube_search') {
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
  if (type === 'x_link') {
    const result = await read('tweets/' + parsePostLink(locator, 'x').id, {
      'tweet.fields': params['tweet.fields'],
    })
    found = { ...result, data: result.data ? [result.data] : [] }
  } else if (type === 'x_search')
    found = await read('tweets/search/recent', { ...params, query: locator })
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
async function lookupPermalink(read, endpoint, params, platform, id) {
  let after
  const pageLimit = 4
  for (let page = 0; page < pageLimit; page++) {
    const result = await read(endpoint, { ...params, limit: SAMPLE, after })
    const post = (result.data || []).find((p) => {
      if (platform === 'facebook' && p.id?.split('_').at(-1) === id) return true
      try {
        return parsePostLink(p.permalink || p.permalink_url, platform).id === id
      } catch {
        return false
      }
    })
    if (post) return { data: [post] }
    after = result.paging?.cursors?.after
    if (!result.paging?.next || !after) break
  }
  sourceError(
    'Không thấy bài trong 200 mục gần nhất mà token đọc được. Dùng ID bài hoặc nhập nguyên văn.',
  )
}
async function facebook({ type, locator, settings: s }, secrets, fetchImpl) {
  const read = facebookReader(s, secrets, fetchImpl)
  const metrics =
    s.order === 'hot' ? ',reactions.limit(0).summary(true),comments.limit(0).summary(true),shares' : ''
  const fields =
    'id,message,story,created_time,permalink_url,full_picture,attachments{media_type,target}' + metrics
  let found
  if (type === 'facebook_link') {
    const link = parsePostLink(locator, 'facebook'),
      { id, page } = link
    if (link.video) {
      const video = await read(id, { fields: 'id,title,description,created_time,permalink_url' })
      if (video.id !== id) sourceError('Meta chưa cấp quyền đọc video này cho nguồn.')
      return normalizeRows(
        [
          {
            externalId: id,
            facebookVideoId: id,
            title: video.title || video.description || 'Video Facebook',
            body: video.description,
            url: link.url,
            publishedAt: video.created_time,
          },
        ],
        s,
      )
    }
    if (/^\d+$/.test(page) && /^\d+$/.test(id))
      found = { data: [await read(page + '_' + id, { fields })] }
    else found = await lookupPermalink(read, 'me/published_posts', { fields }, 'facebook', id)
  } else
    found = await read(locator + '/published_posts', {
      fields,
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
      facebookVideoId:
        p.attachments?.data?.length === 1 && p.attachments.data[0].media_type === 'video'
          ? p.attachments.data[0].target?.id
          : undefined,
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
      fields: 'id,text,timestamp,username',
      reverse: true,
      limit: pageSize,
      after,
    })
    rows.push(
      ...(result.data || []).map(({ id, text, username }) => ({
        id,
        text,
        ...(username ? { author: username } : {}),
      })),
    )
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
  else if (type === 'threads_link') {
    const link = parsePostLink(locator, 'threads'),
      username = new URL(link.url).pathname.split('/')[1].slice(1)
    result = await lookupPermalink(
      read,
      'profile_posts',
      { username, fields: params.fields },
      'threads',
      link.id,
    )
  } else if (type === 'threads_post')
    result = { data: [await read(locator, { fields: params.fields })] }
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
  reddit_hot: redditSource,
  reddit_link: redditSource,
  tiktok_link: tiktokLink,
  facebook_link: facebook,
  x_link: x,
  youtube_link: youtube,
  youtube_channel: youtube,
  youtube_search: youtube,
  youtube_popular: youtube,
  x_account: x,
  x_search: x,
  facebook_page: facebook,
  threads_account: threads,
  threads_search: threads,
  threads_post: threads,
  threads_link: threads,
  tiktok_account: tiktok,
  douyin_items: douyin,
}
