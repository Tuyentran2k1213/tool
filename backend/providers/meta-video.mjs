import {
  bearer,
  deliveryError,
  DELIVERY_STATE,
  numericId,
  publicUrl,
  receipt,
  request,
  requireValue,
} from './transport.mjs'

const POLL_DELAY = 15_000
const MAX_VIDEO_POLLS = 240
const next = (phase, id, wait = 0) => ({
  checkpoint: phase + ':' + id,
  wait,
  committed: phase === 'verify',
})

function stage(raw) {
  if (!raw) return { phase: 'start' }
  const [phase, id] = raw.split(':')
  if (!['upload', 'finish', 'verify'].includes(phase) || !numericId.test(id)) {
    throw deliveryError('Bản ghi video cần kiểm tra.', DELIVERY_STATE.review)
  }
  return { phase, id }
}
// The public video or Reel may already exist once Meta has accepted the final POST.
// From this point on we only poll. Publication is never reissued by the scheduler.
async function verifyVideo({ fetchImpl, version, headers, id, job }) {
  const { data } = await request(
    fetchImpl,
    'https://graph.facebook.com/' + version + '/' + id + '?fields=status',
    { headers, method: 'GET' },
  )
  const status = data?.status
  if (status?.video_status === 'ready' && status.publishing_phase?.status === 'complete') {
    return receipt(id)
  }
  if (
    status?.video_status === 'error' ||
    status?.publishing_phase?.status === 'error' ||
    job.polls >= MAX_VIDEO_POLLS
  ) {
    throw deliveryError(
      'Kiểm tra video ' + id + ' trong Meta Business Suite trước khi xử lý tiếp.',
      DELIVERY_STATE.review,
    )
  }
  return next('verify', id, POLL_DELAY)
}
export async function publishPageVideo({ fetchImpl, version, token, pageId, job }) {
  const headers = bearer(token, 'application/x-www-form-urlencoded')
  const { phase, id } = stage(job.checkpoint)
  if (phase === 'verify') return verifyVideo({ fetchImpl, version, headers, id, job })
  const media = publicUrl(job.mediaUrl)
  const form = (fields) => ({ headers, body: new URLSearchParams(fields) })
  if (job.format === 'video') {
    const result = await request(
      fetchImpl,
      'https://graph-video.facebook.com/' + version + '/' + pageId + '/videos',
      form({ file_url: media, published: 'true', title: job.title, description: job.body }),
    )
    const videoId = receipt(result.data?.id).id
    if (!numericId.test(videoId))
      throw deliveryError('Kiểm tra ID video trả về từ Facebook.', DELIVERY_STATE.review)
    return next('verify', videoId, POLL_DELAY)
  }
  const endpoint = 'https://graph.facebook.com/' + version + '/' + pageId + '/video_reels'
  if (phase === 'start') {
    const { data } = await request(fetchImpl, endpoint, {
      ...form({ upload_phase: 'start' }),
      privateStage: true,
    })
    return next('upload', requireValue(data?.video_id, 'ID phiên tạo Reel', numericId))
  }
  if (phase === 'upload') {
    const { data } = await request(
      fetchImpl,
      'https://rupload.facebook.com/video-upload/' + version + '/' + id,
      { headers: { Authorization: 'OAuth ' + token, file_url: media }, privateStage: true },
    )
    if (data?.success !== true) throw deliveryError('Meta chưa xác nhận nhận tệp Reel.')
    return next('finish', id)
  }
  const { data } = await request(
    fetchImpl,
    endpoint,
    form({
      upload_phase: 'finish',
      video_id: id,
      video_state: 'PUBLISHED',
      title: job.title,
      description: job.body,
    }),
  )
  if (data?.success !== true)
    throw deliveryError(
      'Chưa xác định kết quả xuất bản Reel ' + id + '. Kiểm tra trên Page.',
      DELIVERY_STATE.review,
    )
  return next('verify', id, POLL_DELAY)
}
