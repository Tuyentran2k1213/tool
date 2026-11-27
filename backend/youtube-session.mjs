import { vi } from './i18n/vi.mjs'
import { LIMIT, TIME } from './policy.mjs'

export const UPLOAD_CHECKPOINT_PREFIX = 'yt1:'
export const MAX_UPLOAD_DISPATCHES = 18
const MAX_RECOVERIES = 5
const MAX_SERVER_WAIT = TIME.day
const INCOMPLETE = 308
const GATEWAY_TIMEOUT = 504
export const transientUploadHttp = (status) => TRANSIENT_HTTP.has(status)
const TRANSIENT_HTTP = new Set([408, 429, 500, 502, 503, GATEWAY_TIMEOUT])
const UPLOAD_HOSTS = new Set([
  'www.googleapis.com',
  'youtube.googleapis.com',
  'upload.youtube.googleapis.com',
])

export function stopUpload(message, uncertain = false, retryAfter = null) {
  throw Object.assign(new Error(message), {
    publicMessage: message,
    deliveryState: uncertain ? 'needs_review' : 'failed',
    retryAfter,
  })
}

export function sessionUrl(location, uncertain = false) {
  let url
  try {
    url = new URL(location)
  } catch {
    stopUpload(vi.youtubeInvalidSession, uncertain)
  }
  if (
    url.protocol !== 'https:' ||
    !UPLOAD_HOSTS.has(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !url.pathname.startsWith('/upload/') ||
    url.href.length > LIMIT.urlLength
  )
    stopUpload(vi.youtubeInvalidHost, uncertain)
  return url.href
}

export function serverWait(header) {
  if (header === null) return 0
  const time = /^\d+$/.test(header) ? Number(header) * TIME.second : Date.parse(header) - Date.now()
  if (!Number.isFinite(time) || time < 0) return 0
  if (time > MAX_SERVER_WAIT) stopUpload(vi.youtubeTooLongToRetry, true)
  return time
}

export function rangeOffset(header, total, minimum) {
  const match = header === null ? null : /^bytes=0-(\d+)$/i.exec(header)
  if (header !== null && !match) stopUpload(vi.youtubeBadRange, true)
  const offset = match ? Number(match[1]) + 1 : 0
  if (!Number.isSafeInteger(offset) || offset < minimum || offset > total)
    stopUpload(vi.youtubeBadRange, true)
  return offset
}

export function saveSession(account, job, session, wait = 0) {
  // A specific dispatch may use a confirmed offset. Reclaiming a lost lease bumps
  // polls, so an old offset can never be reused without a new probe.
  const encrypted = account.sealUploadState(job.id, { ...session, expectedPolls: job.polls + 1 })
  return { checkpoint: UPLOAD_CHECKPOINT_PREFIX + encrypted, wait, committed: true }
}
export function readSession(account, job, source) {
  try {
    if (!job.checkpoint.startsWith(UPLOAD_CHECKPOINT_PREFIX)) throw Error()
    const data = account.unsealUploadState(
      job.id,
      job.checkpoint.slice(UPLOAD_CHECKPOINT_PREFIX.length),
    )
    sessionUrl(data.uri, true)
    if (Object.keys(source).some((key) => source[key] !== data.source?.[key])) throw Error()
    if (
      !Number.isSafeInteger(data.confirmed) ||
      data.confirmed < 0 ||
      data.confirmed > source.size ||
      !Number.isSafeInteger(data.failures) ||
      data.failures < 0 ||
      data.failures > MAX_RECOVERIES ||
      (data.sendFrom !== null && data.sendFrom !== data.confirmed)
    )
      throw Error()
    return data
  } catch {
    stopUpload(vi.youtubeCheckpointInvalid, true)
  }
}

export async function transferResult(response, total, minimum) {
  if (!response) return { retry: true, wait: 0 }
  try {
    const wait = serverWait(response.headers.get('retry-after'))
    if (response.status === INCOMPLETE) {
      if (response.headers.has('location')) stopUpload(vi.youtubeUnexpectedRedirect, true)
      return { offset: rangeOffset(response.headers.get('range'), total, minimum), wait }
    }
    if (TRANSIENT_HTTP.has(response.status)) return { retry: true, wait }
    if (response.status === 200 || response.status === 201) {
      let video
      try {
        video = await response.json()
      } catch {
        return { retry: true, wait }
      }
      if (typeof video?.id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(video.id))
        return { id: video.id }
      return { retry: true, wait }
    }
    stopUpload(vi.youtubeCheckBeforeRetry + response.status + ').', true)
  } finally {
    if (!response.bodyUsed) await response.body?.cancel().catch(() => {})
  }
}

export function retrySession(account, job, session, wait = 0) {
  if (session.failures >= MAX_RECOVERIES) stopUpload(vi.youtubeRetryLimit, true)
  const backoff = TIME.second * 2 ** session.failures
  return saveSession(
    account,
    job,
    { ...session, failures: session.failures + 1, sendFrom: null },
    Math.max(wait, backoff),
  )
}
