import { sourceError } from './network.mjs'
import { videoIdFromUrl } from './facebook-video.mjs'
export const linkPlatforms = {
  youtube: 'YouTube',
  threads: 'Threads',
  x: 'X',
  reddit: 'Reddit',
  facebook: 'Facebook Page',
  tiktok: 'TikTok',
}
export const platformOf = (type) => type.split('_')[0]
export const isLink = (type) => type.endsWith('_link') && Object.hasOwn(linkPlatforms, platformOf(type))
export const isImport = (type) => ['threads_selection', 'conversation_import'].includes(type)
export const isPinned = (type) =>
  isImport(type) || isLink(type) || ['threads_post', 'youtube_download'].includes(type)
export const canReadComments = (type) =>
  isImport(type) || (type !== 'youtube_download' && Object.hasOwn(linkPlatforms, platformOf(type)))
const names = {
  youtube: ['youtube.com', 'm.youtube.com', 'youtu.be'],
  x: ['x.com', 'twitter.com', 'mobile.twitter.com'],
  reddit: ['reddit.com', 'old.reddit.com', 'redd.it'],
  facebook: ['facebook.com', 'm.facebook.com'],
  tiktok: ['tiktok.com'],
  threads: ['threads.net', 'threads.com'],
}
export function parsePostLink(value, expected, manual = false) {
  const invalid = () =>
    sourceError(
      'Dán liên kết HTTPS đầy đủ của bài, video hoặc Shorts đúng nền tảng. Với link chia sẻ rút gọn, mở bài và sao chép địa chỉ đầy đủ.',
    )
  let u
  try {
    u = new URL(value)
  } catch {
    invalid()
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) invalid()
  const host = u.hostname.replace(/^www\./, ''),
    platform = Object.keys(names).find((p) => names[p].includes(host))
  if (!platform || (expected && expected !== platform)) invalid()
  const path = u.pathname,
    parts = path.split('/').filter(Boolean)
  let id, page
  switch (platform) {
    case 'youtube':
      id =
        host === 'youtu.be'
          ? parts[0]
          : path === '/watch'
            ? u.searchParams.get('v')
            : /^\/(?:shorts|live)\/([\w-]+)\/?$/.exec(path)?.[1]
      if (!/^[\w-]{11}$/.test(id ?? '')) invalid()
      return { platform, id, url: 'https://www.youtube.com/watch?v=' + id }
    case 'x':
      id = /^\/(?:[\w]+|i\/web)\/status\/(\d{1,22})(?:\/|$)/.exec(path)?.[1]
      break
    case 'reddit':
      id =
        host === 'redd.it' ? parts[0] : /^\/(?:r\/\w+\/)?comments\/([a-z\d]+)(?:\/|$)/i.exec(path)?.[1]
      if (!/^[a-z0-9]{1,16}$/i.test(id ?? '')) invalid()
      break
    case 'tiktok':
      id = /^\/@[\w.]+\/video\/(\d{1,24})\/?$/.exec(path)?.[1]
      break
    case 'threads':
      id = /^\/@[\w.]+\/post\/([\w-]+)\/?$/.exec(path)?.[1]
      break
    case 'facebook': {
      const videoId = videoIdFromUrl(u)
      if (videoId)
        return {
          platform,
          id: videoId,
          video: true,
          url: 'https://www.facebook.com/watch/?v=' + videoId,
        }
      const match = /^\/([\w.]+)\/posts\/(\w+)\/?$/.exec(path)
      page = match?.[1] || u.searchParams.get('id')
      id =
        match?.[2] ||
        (['/permalink.php', '/story.php'].includes(path) ? u.searchParams.get('story_fbid') : null)
      if (
        manual &&
        !id &&
        /^\/(?:groups\/[^/]+\/(?:posts|permalink)|reel|watch\/videos)\/\d+\/?$/.test(path)
      )
        id = parts.at(-1)
      if (!/^[a-z0-9]+$/i.test(id ?? '') || (!manual && !/^[\w.]+$/.test(page ?? ''))) invalid()
      if (page && !/^[\w.]+$/.test(page)) invalid()
      if (page) return { platform, id, page, url: 'https://www.facebook.com/' + page + '/posts/' + id }
      break
    }
  }
  if (!id) invalid()
  return { platform, id, url: 'https://' + host + path.replace(/\/$/, '') }
}
