import {
  bearer,
  deliveryError,
  numericId,
  objectId,
  publicUrl,
  receipt,
  request,
  requireValue,
} from './transport.mjs'
import { publishPage, publishThreads } from './meta.mjs'
const DISCORD_NONCE_LENGTH = 25

async function publishTelegram(ctx) {
  const { job, config, secrets, fetchImpl } = ctx
  const token = requireValue(secrets.botToken, 'Telegram bot token', /^\d{1,30}:[A-Za-z0-9_-]{12,200}$/)
  const chat = requireValue(
    config.chatId,
    'Telegram Chat ID',
    /^(?:-?\d{1,25}|@[A-Za-z][A-Za-z0-9_]{3,40})$/,
  )
  let method = 'sendMessage'
  let payload = { chat_id: chat, text: job.body }
  if (job.format === 'photo' || job.format === 'video') {
    method = job.format === 'photo' ? 'sendPhoto' : 'sendVideo'
    payload = { chat_id: chat, caption: job.body, [job.format]: publicUrl(job.mediaUrl) }
  }
  if (job.format === 'reply') {
    const id = Number(requireValue(job.replyTo, 'Message ID', /^\d{1,14}$/))
    payload.reply_parameters = { message_id: id, allow_sending_without_reply: false }
  }
  const { data } = await request(fetchImpl, 'https://api.telegram.org/bot' + token + '/' + method, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return receipt(data?.ok === true && data.result?.message_id)
}
async function publishDiscord({ job, config, secrets, fetchImpl }) {
  const channelId = requireValue(config.channelId, 'Discord Channel ID', numericId)
  const token = requireValue(secrets.botToken, 'Discord bot token')
  const payload = {
    content: job.body,
    allowed_mentions: { parse: [], replied_user: false },
    nonce: job.id.replaceAll('-', '').slice(0, DISCORD_NONCE_LENGTH),
    enforce_nonce: true,
  }
  if (job.format === 'link')
    payload.content = [job.body, publicUrl(job.mediaUrl)].filter(Boolean).join('\n')
  if (job.format === 'reply')
    payload.message_reference = {
      message_id: requireValue(job.replyTo, 'Discord Message ID', numericId),
      fail_if_not_exists: true,
    }
  const { data } = await request(
    fetchImpl,
    'https://discord.com/api/v10/channels/' + channelId + '/messages',
    {
      headers: { Authorization: 'Bot ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  )
  return receipt(data?.id)
}
async function publishWordPress({ job, config, secrets, fetchImpl }) {
  const siteId = requireValue(config.siteId, 'WordPress site ID', numericId)
  const split = job.body.indexOf('\n')
  const hasTitle = job.format === 'article' && split > 0 && !job.title
  const title = job.title || (hasTitle ? job.body.slice(0, split) : '')
  const content = hasTitle ? job.body.slice(split + 1) : job.body
  // The editor accepts plain text. Render it as such in the external CMS as well.
  const html = content
    .split(/\r?\n\r?\n/)
    .map(
      (p) =>
        '<p>' +
        p
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('\n', '<br>') +
        '</p>',
    )
    .join('')
  const { data } = await request(
    fetchImpl,
    'https://public-api.wordpress.com/rest/v1.1/sites/' + siteId + '/posts/new',
    {
      headers: bearer(secrets.accessToken),
      body: JSON.stringify({ title, content: html, status: 'publish' }),
    },
  )
  return receipt(data?.ID)
}
async function publishLinkedIn({ job, config, secrets, fetchImpl }) {
  const author = requireValue(
    config.author,
    'LinkedIn author URN',
    /^urn:li:(?:person|organization):[a-zA-Z0-9_-]{1,100}$/,
  )
  const version = requireValue(config.apiVersion, 'LinkedIn-Version', /^20\d{2}(?:0[1-9]|1[0-2])$/)
  const { headers } = await request(fetchImpl, 'https://api.linkedin.com/rest/posts', {
    headers: {
      ...bearer(secrets.accessToken),
      'LinkedIn-Version': version,
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      author,
      commentary: job.body,
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }),
  })
  return receipt(headers.get('x-restli-id'))
}
async function publishX({ job, secrets, fetchImpl }) {
  const text =
    job.format === 'link' ? [job.body, publicUrl(job.mediaUrl)].filter(Boolean).join('\n') : job.body
  const { data } = await request(fetchImpl, 'https://api.x.com/2/tweets', {
    headers: bearer(secrets.accessToken),
    body: JSON.stringify({ text }),
  })
  return receipt(data?.data?.id)
}
async function publishYouTube({ job, config, secrets, account, fetchImpl }) {
  if (job.format === 'video' || job.format === 'shorts') {
    const { uploadYouTube } = await import('../youtube-upload.mjs')
    return uploadYouTube({ account, job, fetchImpl })
  }
  const base = 'https://www.googleapis.com/youtube/v3/'
  const channelId = requireValue(config.channelId, 'YouTube channel ID', objectId)
  const headers = bearer(secrets.accessToken)
  let path = 'posts'
  let snippet
  if (job.format === 'community') {
    if (config.communityPilot !== 'yes')
      throw deliveryError(
        'Bài cộng đồng cần dự án đã được duyệt Posts API pilot. Có thể chuyển sang đăng thủ công.',
      )
    snippet = { channelId, textDisplay: job.body }
  } else {
    const target = requireValue(job.replyTo, 'YouTube target ID', objectId)
    const isReply = job.format === 'reply'
    const asset = isReply ? 'comments' : 'videos'
    const result = await request(fetchImpl, base + asset + '?part=snippet&id=' + target, {
      headers,
      method: 'GET',
      privateStage: true,
    })
    if (result.data?.items?.[0]?.snippet?.channelId !== channelId) {
      throw deliveryError('Mục tiêu không thuộc kênh YouTube đang cấu hình.')
    }
    path = isReply ? 'comments' : 'commentThreads'
    snippet = isReply
      ? { parentId: target, textOriginal: job.body }
      : { channelId, videoId: target, topLevelComment: { snippet: { textOriginal: job.body } } }
  }
  const { data } = await request(fetchImpl, base + path + '?part=snippet', {
    headers,
    body: JSON.stringify({ snippet }),
  })
  return receipt(data?.id)
}
const publishers = {
  facebook_page: publishPage,
  threads: publishThreads,
  telegram: publishTelegram,
  discord: publishDiscord,
  x: publishX,
  youtube: publishYouTube,
  wordpress: publishWordPress,
  linkedin: publishLinkedIn,
}

export function publish(account, job, fetchImpl) {
  const adapter = publishers[account.platform]
  if (!adapter) throw deliveryError('Kênh này cần hoàn tất xuất bản thủ công.')
  return adapter({
    job,
    account,
    fetchImpl,
    secrets: account.secrets || {},
    config: { ...account.config, ...account.settings },
  })
}
