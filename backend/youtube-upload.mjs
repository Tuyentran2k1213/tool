import { open } from 'node:fs/promises'
import { vi } from './i18n/vi.mjs'
import { LIMIT } from './policy.mjs'
import {
  MAX_UPLOAD_DISPATCHES,
  readSession,
  retrySession,
  saveSession,
  sessionUrl,
  stopUpload,
  transferResult,
  transientUploadHttp,
  serverWait,
} from './youtube-session.mjs'

const INIT_URL =
  'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status'
const CHANNEL_URL = 'https://www.googleapis.com/youtube/v3/channels?part=id&mine=true'
const ALLOWED_PRIVACY = new Set(['public', 'unlisted', 'private'])
const AUTH = (token) => ({ Authorization: 'Bearer ' + token })

async function metadataRequest(fetchImpl, url, options, message, uncertain) {
  let response
  try {
    response = await fetchImpl(url, { ...options, redirect: 'error' })
  } catch {
    stopUpload(message, uncertain, 0)
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    const wait = transientUploadHttp(response.status)
      ? serverWait(response.headers.get('retry-after'))
      : null
    stopUpload(message + ' (HTTP ' + response.status + ')', uncertain, wait)
  }
  return response
}
async function verifyChannel(token, channelId, fetchImpl, uncertain) {
  const response = await metadataRequest(
    fetchImpl,
    CHANNEL_URL,
    {
      headers: AUTH(token),
      signal: AbortSignal.timeout(LIMIT.oauthTimeoutMs),
    },
    vi.youtubeChannelMismatch,
    uncertain,
  )
  let data
  try {
    data = await response.json()
  } catch {
    stopUpload(vi.youtubeChannelMismatch, uncertain)
  }
  if (!data?.items?.some((item) => item.id === channelId))
    stopUpload(vi.youtubeChannelMismatch, uncertain)
}
async function startSession(job, settings, media, token, fetchImpl) {
  const privacy = settings.privacy || 'private'
  if (!ALLOWED_PRIVACY.has(privacy)) stopUpload(vi.invalidVisibility)
  const snippet = {
    title: (job.title || job.body || 'Video').slice(0, 100),
    description: (job.body || '').slice(0, LIMIT.youtubeDescriptionLength),
  }
  const status = { privacyStatus: privacy }
  if (['yes', 'no'].includes(settings.madeForKids))
    status.selfDeclaredMadeForKids = settings.madeForKids === 'yes'
  if (['yes', 'no'].includes(settings.syntheticMedia))
    status.containsSyntheticMedia = settings.syntheticMedia === 'yes'
  const response = await metadataRequest(
    fetchImpl,
    INIT_URL,
    {
      method: 'POST',
      signal: AbortSignal.timeout(LIMIT.uploadInitMs),
      headers: {
        ...AUTH(token),
        'Content-Type': 'application/json',
        'X-Upload-Content-Length': String(media.size),
        'X-Upload-Content-Type': media.mime,
      },
      body: JSON.stringify({ snippet, status }),
    },
    vi.youtubeInitUnavailable,
    false,
  )
  await response.body?.cancel().catch(() => {})
  return sessionUrl(response.headers.get('location'))
}

async function put(fetchImpl, uri, options) {
  // A missing response can mean the last byte reached Google. The caller always
  // saves a probe request for this same session, independent of the error string.
  try {
    return await fetchImpl(uri, { ...options, method: 'PUT', redirect: 'manual' })
  } catch {
    return null
  }
}
async function resume({ account, job, file, source, token, fetchImpl, session }) {
  const { uri } = session
  let start = session.sendFrom
  if (start === null || session.expectedPolls !== job.polls) {
    const response = await put(fetchImpl, uri, {
      signal: AbortSignal.timeout(LIMIT.uploadInitMs),
      headers: { ...AUTH(token), 'Content-Length': '0', 'Content-Range': 'bytes */' + source.size },
    })
    const result = await transferResult(response, source.size, session.confirmed)
    if (result.id) return { id: result.id }
    if (result.retry || result.offset === source.size)
      return retrySession(account, job, session, result.wait)
    start = result.offset
    session = { ...session, confirmed: start }
    if (result.wait) return saveSession(account, job, { ...session, sendFrom: start }, result.wait)
  }
  const end = source.size - 1
  const stream = file.createReadStream({ start, end, autoClose: false })
  try {
    const response = await put(fetchImpl, uri, {
      signal: AbortSignal.timeout(LIMIT.uploadTimeoutMs),
      duplex: 'half',
      headers: {
        ...AUTH(token),
        'Content-Type': source.mime,
        'Content-Length': String(source.size - start),
        'Content-Range': 'bytes ' + start + '-' + end + '/' + source.size,
      },
      body: stream,
    })
    const result = await transferResult(response, source.size, start)
    if (result.id) return { id: result.id }
    if (result.retry || result.offset === start || result.offset === source.size) {
      return retrySession(account, job, { ...session, confirmed: result.offset ?? start }, result.wait)
    }
    return saveSession(
      account,
      job,
      { ...session, confirmed: result.offset, sendFrom: result.offset },
      result.wait,
    )
  } finally {
    stream.destroy()
  }
}

export async function uploadYouTube({ account, job, fetchImpl = fetch }) {
  const recovering = Boolean(job.checkpoint)
  if (
    !job.id ||
    typeof account.sealUploadState !== 'function' ||
    typeof account.unsealUploadState !== 'function'
  ) {
    stopUpload(vi.youtubeCheckpointInvalid, recovering)
  }
  if (job.polls >= MAX_UPLOAD_DISPATCHES) stopUpload(vi.youtubeRetryLimit, true)
  const mediaId = job.mediaUrl.replace(/^local:/, '')
  const media = account.readMedia(mediaId)
  if (!media?.mime.startsWith('video/')) stopUpload(vi.youtubeVideoRequired, recovering)
  const token = account.secrets.accessToken,
    settings = account.settings || account.config
  if (!token) stopUpload(vi.youtubeAuthNeeded, recovering)
  if (!settings.channelId) stopUpload(vi.youtubeChannelRequired, recovering)
  let file
  try {
    try {
      file = await open(media.filename, 'r')
    } catch {
      stopUpload(vi.youtubeSourceChanged, recovering)
    }
    const stat = await file.stat()
    if (
      !stat.isFile() ||
      stat.size !== media.size ||
      !Number.isSafeInteger(stat.size) ||
      stat.size <= 0
    ) {
      stopUpload(vi.youtubeSourceChanged, recovering)
    }
    const source = {
      mediaId,
      channelId: settings.channelId,
      size: stat.size,
      mime: media.mime,
      mtimeMs: stat.mtimeMs,
      ino: stat.ino,
    }
    const session = recovering ? readSession(account, job, source) : null
    try {
      await verifyChannel(token, settings.channelId, fetchImpl, recovering)
    } catch (error) {
      if (session && Number.isFinite(error.retryAfter))
        return retrySession(account, job, session, error.retryAfter)
      throw error
    }
    if (session) return await resume({ account, job, file, source, token, fetchImpl, session })
    const uri = await startSession(job, settings, media, token, fetchImpl)
    // The scheduler persists this encrypted capability and the account binding
    // before sending any irreversible media bytes.
    return saveSession(account, job, { uri, source, failures: 0, confirmed: 0, sendFrom: 0 })
  } finally {
    await file?.close()
  }
}
