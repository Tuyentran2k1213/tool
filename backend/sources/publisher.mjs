import { SaxesParser } from 'saxes'
import { readPublisherFeed, publisherUrl, sourceError } from './network.mjs'
import { hasScore, normalizeRows, plainText } from './rows.mjs'

const RSS_ITEM_DEPTH = 3
const MAX_ITEMS = 100
const MAX_DEPTH = 32
function resolveLink(value, base) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    return new URL(value, base).href
  } catch {
    return ''
  }
}
function feedMedia(value, base, hosts) {
  if (!value) return ''
  try {
    const u = publisherUrl(value, base)
    return hosts.includes(u.hostname) ? u.href : ''
  } catch {
    return ''
  }
}
function jsonEntries(raw) {
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    sourceError('Feed JSON không hợp lệ.')
  }
  const items = Array.isArray(parsed) ? parsed : parsed?.items
  if (!Array.isArray(items)) sourceError('Feed JSON cần mảng items hoặc danh sách bài.')
  return items
    .slice(0, MAX_ITEMS)
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const attachments = Array.isArray(item.attachments) ? item.attachments : []
      const media = attachments.find(
        (x) => x?.url && /^(?:video|audio|image)\//.test(x.mime_type || ''),
      )
      return {
        externalId: item.externalId ?? item.id,
        title: item.title,
        body: item.body ?? item.content_text ?? (plainText(item.content_html) || item.summary),
        url: item.url || item.external_url,
        publishedAt: item.publishedAt || item.date_published,
        score: item.score,
        mediaUrl: item.mediaUrl || media?.url,
        mediaMime: item.mediaMime || media?.mime_type,
        stemUrl: item.stemUrl,
        imageUrl: item.imageUrl || item.image,
        cues: item.cues,
        transcript: item.transcript,
        transcriptLanguage: item.transcriptLanguage,
      }
    })
}
function xmlEntries(raw, trends = false) {
  const parser = new SaxesParser({ xmlns: false }),
    path = [],
    rows = []
  let item = null,
    itemDepth = 0,
    root = ''
  const local = (name) => name.toLowerCase().split(':').pop()
  parser.on('doctype', () => sourceError('Feed XML không chấp nhận DTD.'))
  parser.on('opentag', (node) => {
    const tag = local(node.name)
    if (!path.length) root = tag
    if (path.length >= MAX_DEPTH) sourceError('Feed XML lồng quá sâu.')
    const attrs = node.attributes
    path.push({ tag, name: node.name.toLowerCase(), text: '' })
    if (
      !item &&
      rows.length < MAX_ITEMS &&
      ((root === 'rss' &&
        path.length === RSS_ITEM_DEPTH &&
        path[1].tag === 'channel' &&
        tag === 'item') ||
        (root === 'feed' && path.length === 2 && tag === 'entry'))
    ) {
      item = {}
      itemDepth = path.length
    }
    if (!item || path.length !== itemDepth + 1) return
    if (tag === 'enclosure' || (tag === 'link' && attrs.rel === 'enclosure')) {
      item.mediaUrl = attrs.url || attrs.href
      item.mediaMime = attrs.type
    }
    if (tag === 'link' && attrs.href && (!attrs.rel || attrs.rel === 'alternate')) item.url = attrs.href
    if (node.name.toLowerCase() === 'media:thumbnail') item.imageUrl = attrs.url
  })
  const capture = (text) => {
    if (item && path.length >= itemDepth + 1) {
      path[itemDepth].text += text
      if (trends && path.length === itemDepth + 2) path.at(-1).text += text
    }
  }
  parser.on('text', capture)
  parser.on('cdata', capture)
  parser.on('closetag', () => {
    const depth = path.length,
      frame = path.pop()
    if (!item) return
    if (depth === itemDepth) {
      rows.push(item)
      item = null
      return
    }
    if (trends && depth === itemDepth + 2 && path.at(-1)?.name === 'ht:news_item') {
      if (frame.name === 'ht:news_item_url' && !item.newsUrl) item.newsUrl = frame.text.trim()
      if (frame.name === 'ht:news_item_title' && !item.newsTitle) item.newsTitle = plainText(frame.text)
    }
    if (depth !== itemDepth + 1) return
    const text = frame.text.trim()
    if (!text) return
    switch (frame.name.startsWith('atom:') ? frame.tag : frame.name) {
      case 'guid':
      case 'id':
        item.externalId = text
        break
      case 'title':
        item.title = plainText(text)
        break
      case 'link':
        if (!item.url) item.url = text
        break
      case 'description':
      case 'summary':
        if (!item.body) item.body = plainText(text)
        break
      case 'content:encoded':
      case 'content':
        item.body = plainText(text)
        break
      case 'pubdate':
      case 'published':
      case 'dc:date':
        item.publishedAt = text
        break
      case 'updated':
        if (!item.publishedAt) item.publishedAt = text
        break
      case 'ht:approx_traffic': {
        if (trends) {
          const hit = /^([\d,.]+)([KMB]?)\+?$/i.exec(text)
          if (hit)
            item.score =
              Number(hit[1].replaceAll(',', '')) *
              ({ K: 1e3, M: 1e6, B: 1e9 }[hit[2].toUpperCase()] || 1)
        }
        break
      }
      case 'score':
        item.score = text
        break
    }
  })
  try {
    parser.write(raw).close()
  } catch (e) {
    if (e.status) throw e
    sourceError('Feed RSS/Atom không hợp lệ.')
  }
  if (!['rss', 'feed'].includes(root)) sourceError('Cần RSS 2.0 hoặc Atom 1.0.')
  return rows
}
export async function acquireTrends(source, read = readPublisherFeed, signal) {
  const feed = await read('https://trends.google.com/trending/rss?geo=' + source.locator, { signal })
  const rows = xmlEntries(feed.text, true).map((r) => ({
    ...r,
    externalId: JSON.stringify([source.locator, r.title, r.publishedAt]),
    url:
      r.newsUrl ||
      'https://trends.google.com/trends/explore?geo=' +
        source.locator +
        '&q=' +
        encodeURIComponent(r.title),
    body: ['Từ khóa đang tăng tại ' + source.locator + ': ' + r.title, r.newsTitle]
      .filter(Boolean)
      .join('\n'),
  }))
  return normalizeRows(rows, source.settings)
}
export async function acquirePublisher(source, secrets, readFeed = readPublisherFeed, signal) {
  const feed = await readFeed(source.locator, { token: secrets.feedToken || '', signal })
  signal?.throwIfAborted()
  const rows = source.type === 'publisher_rss' ? xmlEntries(feed.text) : jsonEntries(feed.text)
  const ranked = source.settings.order === 'hot' ? rows.filter((row) => hasScore(row.score)) : rows
  if (rows.length && !ranked.length) sourceError('Nhà xuất bản chưa cung cấp điểm để sắp xếp hot.')
  const hosts = [new URL(source.locator).hostname, ...source.settings.allowedMediaHosts]
  return normalizeRows(
    ranked.map((row) => {
      const url = resolveLink(row.url, feed.url)
      return {
        ...row,
        externalId: row.externalId ?? url,
        url,
        mediaUrl: feedMedia(row.mediaUrl, feed.url, hosts),
        stemUrl: feedMedia(row.stemUrl, feed.url, hosts),
        imageUrl: feedMedia(row.imageUrl, feed.url, hosts),
      }
    }),
    source.settings,
  )
}
