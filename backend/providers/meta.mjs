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
import { publishPageVideo } from './meta-video.mjs'

export async function publishPage({ job, config, secrets, fetchImpl }) {
  const id = requireValue(config.pageId, 'Page ID', numericId)
  const version = requireValue(
    config.apiVersion || 'v27.0',
    'phiên bản Graph API',
    /^v\d{1,3}\.\d{1,2}$/,
  )
  if (['reel', 'video'].includes(job.format))
    return publishPageVideo({ fetchImpl, version, token: secrets.accessToken, pageId: id, job })
  let endpoint = id + '/feed'
  let fields = { message: job.body }
  if (job.format === 'link') fields.link = publicUrl(job.mediaUrl)
  if (job.format === 'photo') {
    endpoint = id + '/photos'
    fields = { caption: job.body, url: publicUrl(job.mediaUrl) }
  }
  if (['comment', 'reply'].includes(job.format))
    endpoint = requireValue(job.replyTo, 'ID bài hoặc bình luận', objectId) + '/comments'
  const result = await request(fetchImpl, 'https://graph.facebook.com/' + version + '/' + endpoint, {
    headers: bearer(secrets.accessToken, 'application/x-www-form-urlencoded'),
    body: new URLSearchParams(fields),
  })
  return receipt(result.data?.post_id ?? result.data?.id)
}

const CONTAINER_POLL_INTERVAL = 12_000
const MAX_CONTAINER_WAITS = 50
export async function publishThreads({ job, config, secrets, fetchImpl }) {
  const id = requireValue(config.userId, 'Threads user ID', numericId)
  const base = 'https://graph.threads.net/v1.0/'
  const headers = bearer(secrets.accessToken, 'application/x-www-form-urlencoded')
  if (!job.checkpoint) {
    const fields = { media_type: 'TEXT', text: job.body }
    if (job.format === 'reply')
      fields.reply_to_id = requireValue(job.replyTo, 'ID bài Threads', numericId)
    if (job.format === 'photo' || job.format === 'video') {
      const video = job.format === 'video'
      fields.media_type = video ? 'VIDEO' : 'IMAGE'
      fields[video ? 'video_url' : 'image_url'] = publicUrl(job.mediaUrl)
    }
    const { data } = await request(fetchImpl, base + id + '/threads', {
      headers,
      body: new URLSearchParams(fields),
      privateStage: true,
    })
    return {
      checkpoint: requireValue(data?.id, 'container ID', numericId),
      wait: CONTAINER_POLL_INTERVAL,
    }
  }
  const container = requireValue(job.checkpoint, 'container ID', numericId)
  const { data: status } = await request(fetchImpl, base + container + '?fields=status', {
    method: 'GET',
    headers,
    privateStage: true,
  })
  if (status?.status === 'IN_PROGRESS' && job.polls < MAX_CONTAINER_WAITS)
    return { checkpoint: container, wait: CONTAINER_POLL_INTERVAL }
  if (status?.status !== 'FINISHED')
    throw deliveryError('Container Threads chưa sẵn sàng hoặc đã hết hạn. Kiểm tra trên Threads.')
  const { data } = await request(fetchImpl, base + id + '/threads_publish', {
    headers,
    body: new URLSearchParams({ creation_id: container }),
  })
  return receipt(data?.id)
}
