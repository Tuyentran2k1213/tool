import { isPublisherType, validateSource } from './definitions.mjs'
import { acquirePublisher, acquireTrends } from './publisher.mjs'
import { crawlPublicPage } from './web-crawl.mjs'
import { nativeSources } from './native.mjs'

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
  if (definition.type === 'threads_selection')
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
  if (definition.type === 'google_trends') return acquireTrends(definition, readFeed, signal)
  if (definition.type === 'public_html') return crawlPublicPage(definition, { read: readPage, signal })
  return isPublisherType(definition.type)
    ? acquirePublisher(definition, secrets, readFeed, signal)
    : nativeSources[definition.type](definition, secrets, request)
}
