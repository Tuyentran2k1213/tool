import { isPublisherType, validateSource } from './definitions.mjs'
import { acquirePublisher, acquireTrends } from './publisher.mjs'
import { crawlPublicPage } from './web-crawl.mjs'
import { isImport, isLink, parsePostLink } from './conversation-links.mjs'
import { nativeApi } from './provider-read.mjs'
import { LIMIT } from '../policy.mjs'
import { sourceError } from './network.mjs'
import { nativeSources } from './native.mjs'
import { readThreadsFeed, threadsFeed } from './ranked-threads.mjs'

export { providerCatalog, validateSource } from './definitions.mjs'
export { downloadPublisherMedia } from './network.mjs'
export async function acquireSource({
  source,
  secrets = {},
  fetchImpl = fetch,
  readFeed,
  readPage,
  signal,
}) {
  signal?.throwIfAborted()
  const definition = validateSource(source)
  if (isImport(definition.type))
    return [
      {
        externalId: definition.locator,
        url: definition.locator,
        title: definition.settings.topic.split('\n')[0].slice(0, 100),
        body: definition.settings.topic,
        publishedAt: null,
      },
    ]
  const request = signal
    ? (url, options) =>
        fetchImpl(url, { ...options, signal: AbortSignal.any([options.signal, signal]) })
    : fetchImpl
  if (definition.type === threadsFeed) return readThreadsFeed(definition, secrets, readFeed, signal)
  if (definition.type === 'google_trends') return acquireTrends(definition, readFeed, signal)
  if (definition.type === 'public_html') return crawlPublicPage(definition, { read: readPage, signal })
  if (isPublisherType(definition.type)) return acquirePublisher(definition, secrets, readFeed, signal)
  if (definition.type === 'youtube_download') {
    const { id, url } = parsePostLink(definition.locator, 'youtube')
    const meta = await nativeApi(request, 'https://www.youtube.com/')('oembed', { url, format: 'json' })
    if (typeof meta.title !== 'string' || !meta.title.trim())
      sourceError('YouTube chưa cấp tiêu đề cho video này.')
    return [
      {
        externalId: id,
        url,
        title: meta.title.slice(0, LIMIT.titleLength),
        body: meta.title,
        publishedAt: null,
      },
    ]
  }
  const rows = await nativeSources[definition.type](definition, secrets, request)
  if (isLink(definition.type) && !rows.length)
    sourceError('Không đọc được bài từ liên kết. Kiểm tra quyền của nguồn hoặc nhập nguyên văn.')
  return rows
}
