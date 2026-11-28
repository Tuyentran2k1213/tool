import { lookup as dnsLookup } from 'node:dns/promises'
import { request as httpsRequest } from 'node:https'
import { open, unlink } from 'node:fs/promises'
import ipaddr from 'ipaddr.js'
import { LIMIT } from '../policy.mjs'

export const FEED_BYTES = 1_048_576
const FEED_TIMEOUT = 20_000
const DOWNLOAD_TIMEOUT = 180_000
const HTTP_REDIRECT = Object.freeze({
  moved: 301,
  found: 302,
  seeOther: 303,
  temporary: 307,
  permanent: 308,
})
const REDIRECTS = new Set(Object.values(HTTP_REDIRECT))
const DNS_MAX_NAME = 253
const GLOBAL_V6_BITS = 3
const FILE_PERMISSIONS = 0o600
const MAX_REDIRECTS = 3
const SIGNATURE_BYTES = 16
export function sourceError(message, status = 400) {
  throw Object.assign(new Error(message), { status, publicMessage: message })
}
export function hostName(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase()
  if (
    text.length > DNS_MAX_NAME ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(text) ||
    /(?:^|\.)(localhost|internal|local|home|lan|invalid|test)$/.test(text)
  )
    sourceError('Chỉ chấp nhận tên miền Internet công khai.')
  return text
}
export function publisherUrl(input, base) {
  let url
  try {
    url = new URL(input, base)
  } catch {
    sourceError('URL nhà xuất bản không hợp lệ.')
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.href.length > LIMIT.urlLength
  )
    sourceError('URL nhà xuất bản cần HTTPS cổng chuẩn và không chứa thông tin đăng nhập.')
  hostName(url.hostname)
  url.hash = ''
  return url
}
export function publicAddress(value) {
  try {
    const ip = ipaddr.parse(value)
    if (ip.kind() === 'ipv4') return ip.range() === 'unicast' && ip.toString() !== '168.63.129.16'
    return ip.range() === 'unicast' && ip.match(ipaddr.parse('2000::'), GLOBAL_V6_BITS)
  } catch {
    return false
  }
}
async function pinnedLookup(host, signal, lookup) {
  signal.throwIfAborted()
  let stop
  const timed = new Promise((_, reject) => {
    stop = () => reject(Error('DNS timeout'))
    signal.addEventListener('abort', stop, { once: true })
  })
  let records
  try {
    records = await Promise.race([lookup(host, { all: true, verbatim: true }), timed])
  } finally {
    signal.removeEventListener('abort', stop)
  }
  if (!Array.isArray(records) || !records.length || records.some((r) => !publicAddress(r.address)))
    sourceError('Tên miền trỏ tới mạng không được phép.')
  const selected = records[0]
  return (name, options, callback) => {
    if (name !== host) return callback(Error('DNS pin mismatch'))
    if (options.all) callback(null, [selected])
    else callback(null, selected.address, selected.family)
  }
}
function connect(url, options) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(url, options, resolve)
    req.once('error', reject)
    req.end()
  })
}
export function pinnedTransport({ lookup = dnsLookup, openRequest = connect } = {}) {
  return async function get(
    input,
    {
      allowedHosts,
      token = '',
      maxBytes = FEED_BYTES,
      timeout = FEED_TIMEOUT,
      signal: externalSignal,
      beforeRequest,
    } = {},
  ) {
    let url = publisherUrl(input)
    const initialOrigin = url.origin,
      deadline = AbortSignal.timeout(timeout),
      signal = externalSignal ? AbortSignal.any([externalSignal, deadline]) : deadline
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (allowedHosts && !allowedHosts.includes(url.hostname))
        sourceError('Host tệp không nằm trong danh sách nhà xuất bản đã cho phép.')
      if (beforeRequest) await beforeRequest(url, signal)
      let response
      try {
        const pin = await pinnedLookup(url.hostname, signal, lookup)
        const headers = { 'Accept-Encoding': 'identity', 'User-Agent': 'KenhStudio/1.0' }
        if (token && url.origin === initialOrigin) headers.Authorization = 'Bearer ' + token
        response = await openRequest(url, {
          method: 'GET',
          headers,
          agent: false,
          servername: url.hostname,
          autoSelectFamily: false,
          lookup: pin,
          signal,
        })
      } catch (error) {
        if (error.status) throw error
        sourceError('Không kết nối được tới máy chủ nguồn.', 502)
      }
      if (REDIRECTS.has(response.statusCode)) {
        const location = response.headers.location
        response.destroy()
        if (!location || hop === MAX_REDIRECTS)
          sourceError('Nguồn chuyển hướng quá nhiều hoặc thiếu địa chỉ.')
        url = publisherUrl(location, url)
        continue
      }
      if (response.statusCode !== 200) {
        response.destroy()
        const code = response.statusCode
        const message = 'Máy chủ nguồn trả HTTP ' + code + '.'
        throw Object.assign(new Error(message), {
          status: 502,
          publicMessage: message,
          upstreamStatus: code,
        })
      }
      const length = response.headers['content-length']
      if (
        (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) ||
        (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')
      ) {
        response.destroy()
        sourceError('Nguồn từ chối yêu cầu, dùng nén ngoài hỗ trợ hoặc vượt giới hạn dung lượng.', 502)
      }
      return {
        body: response,
        mime: String(response.headers['content-type'] || '')
          .split(';')[0]
          .trim()
          .toLowerCase(),
        url: url.href,
      }
    }
  }
}
const productionGet = pinnedTransport()
async function consume(body, maxBytes, write, signal, allowEmpty = false) {
  let size = 0
  try {
    for await (const chunk of body) {
      signal?.throwIfAborted()
      const bytes = Buffer.from(chunk)
      size += bytes.length
      if (size > maxBytes) sourceError('Dữ liệu từ nguồn vượt giới hạn dung lượng.', 413)
      await write(bytes)
    }
    if (!size && !allowEmpty) sourceError('Nguồn trả về dữ liệu trống.', 502)
    return size
  } finally {
    body.destroy?.()
  }
}
export async function readDocument(
  url,
  { get = productionGet, signal, allowEmpty = false, ...options } = {},
) {
  signal?.throwIfAborted()
  const res = await get(url, { ...options, maxBytes: FEED_BYTES, signal })
  const chunks = []
  await consume(res.body, FEED_BYTES, (b) => chunks.push(b), signal, allowEmpty)
  return {
    mime: res.mime,
    text: Buffer.concat(chunks)
      .toString('utf8')
      .replace(/^\uFEFF/, ''),
    url: res.url,
  }
}
export async function readPublisherFeed(url, options) {
  const { text, url: finalUrl } = await readDocument(url, options)
  return { text, url: finalUrl }
}
const signatures = Object.freeze({
  png: Buffer.from('89504e470d0a1a0a', 'hex'),
  jpeg: Buffer.from('ffd8ff', 'hex'),
  ebml: Buffer.from('1a45dfa3', 'hex'),
  mpegLead: 0xff,
  mpegMask: 0xe0,
  brandOffset: 4,
  formOffset: 8,
})
function detectedMime(b, expected) {
  if (b.length < SIGNATURE_BYTES) return ''
  const starts = (prefix, offset = 0) => b.indexOf(prefix, offset) === offset
  if (starts(signatures.png)) return 'image/png'
  if (starts(signatures.jpeg)) return 'image/jpeg'
  if (starts('RIFF') && starts('WEBP', signatures.formOffset)) return 'image/webp'
  if (starts('RIFF') && starts('WAVE', signatures.formOffset)) return 'audio/wav'
  if (starts('OggS')) return 'audio/ogg'
  if (starts('fLaC')) return 'audio/flac'
  if (starts('ftyp', signatures.brandOffset)) {
    if (starts('qt  ', signatures.formOffset)) return 'video/quicktime'
    return expected === 'audio/mp4' ? 'audio/mp4' : 'video/mp4'
  }
  if (starts(signatures.ebml)) return expected === 'audio/webm' ? 'audio/webm' : 'video/webm'
  if (
    starts('ID3') ||
    (b[0] === signatures.mpegLead && (b[1] & signatures.mpegMask) === signatures.mpegMask)
  )
    return 'audio/mpeg'
  return ''
}
export async function downloadPublisherMedia({
  url,
  destination,
  maxBytes = LIMIT.mediaFileBytes,
  expectedMime = '',
  allowedHosts,
  get = productionGet,
  signal,
}) {
  signal?.throwIfAborted()
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > LIMIT.mediaFileBytes)
    sourceError('Giới hạn kích thước tệp không hợp lệ.')
  if (!Array.isArray(allowedHosts) || !allowedHosts.length)
    sourceError('Thiếu host đã cấp quyền tải tệp.')
  const hosts = allowedHosts.map(hostName)
  const target = publisherUrl(url)
  if (!hosts.includes(target.hostname)) sourceError('Host tệp chưa được cấp quyền.')
  const res = await get(target.href, {
    allowedHosts: hosts,
    maxBytes,
    timeout: DOWNLOAD_TIMEOUT,
    signal,
  })
  let file,
    header = Buffer.alloc(0),
    mime = ''
  try {
    file = await open(destination, 'wx', FILE_PERMISSIONS)
    const expected = String(expectedMime || '')
      .split(';')[0]
      .trim()
      .toLowerCase()
    const declared = res.mime === 'application/octet-stream' ? '' : res.mime
    const validate = () => {
      mime = detectedMime(header, expected || declared)
      if (!mime || (expected && expected !== mime) || (declared && declared !== mime))
        sourceError('Định dạng tệp khác với khai báo hoặc không được hỗ trợ.')
    }
    const size = await consume(
      res.body,
      maxBytes,
      async (bytes) => {
        if (header.length < SIGNATURE_BYTES) {
          header = Buffer.concat([header, bytes.subarray(0, SIGNATURE_BYTES - header.length)])
          if (header.length === SIGNATURE_BYTES) validate()
        }
        await file.writeFile(bytes)
      },
      signal,
    )
    if (!mime) validate()
    await file.close()
    return { mime, size }
  } catch (error) {
    if (file) {
      await file.close()
      await unlink(destination).catch(() => {})
    }
    throw error
  } finally {
    res.body.destroy?.()
  }
}
