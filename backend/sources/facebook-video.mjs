import { nativeApi, bearer, requireSecret } from './provider-read.mjs'
import { sourceError, publisherUrl } from './network.mjs'

export const facebookId = (value) => typeof value === 'string' && /^\d{1,32}$/.test(value)
export function videoIdFromUrl(url) {
  const path = url.pathname
  const id =
    /^\/(?:reel|(?:[\w.]+)\/videos(?:\/pcb\.\d+)?)\/(\d+)\/?$/.exec(path)?.[1] ||
    (/^\/watch\/?$/.test(path) ? url.searchParams.get('v') : '')
  return facebookId(id) ? id : ''
}
export function facebookReader(settings, secrets, fetchImpl) {
  return nativeApi(
    fetchImpl,
    'https://graph.facebook.com/' + settings.apiVersion + '/',
    bearer(requireSecret(secrets.accessToken)),
  )
}
export async function videoDownload(read, id) {
  if (!facebookId(id)) sourceError('ID video Facebook không hợp lệ.')
  const video = await read(id, { fields: 'id,source' })
  if (video.id !== id || !video.source)
    sourceError('Meta chưa cấp tệp video cho token của nguồn. Bạn có thể tải tệp gốc lên Studio.')
  const url = publisherUrl(video.source)
  if (!url.hostname.endsWith('.fbcdn.net') && !url.hostname.endsWith('.facebook.com'))
    sourceError('Meta trả về host video ngoài danh sách được hỗ trợ.')
  return { url: url.href, allowedHosts: [url.hostname] }
}
