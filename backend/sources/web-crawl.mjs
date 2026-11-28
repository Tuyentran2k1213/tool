import { setTimeout as pause } from 'node:timers/promises'
import robotsParser from 'robots-parser'
import { parseHtmlPosts, postKey } from './html-posts.mjs'
import { publisherUrl, readDocument, sourceError } from './network.mjs'
import { normalizeRows } from './rows.mjs'
import { TIME } from '../policy.mjs'

const BOT = 'KenhStudio',
  MAX_DETAIL = 4,
  DEADLINE_SECONDS = 55,
  RULE_MINUTES = 15,
  GONE = 410,
  DEADLINE = DEADLINE_SECONDS * TIME.second,
  RULE_TTL = RULE_MINUTES * TIME.minute
const MAX_ORIGINS = 64,
  MAX_CACHE_TEXT = 65536,
  rulesCache = new Map(),
  nextRead = new Map()
async function rulesFor(root, read, signal) {
  const url = new URL('/robots.txt', root).href,
    cache = read === readDocument
  const saved = cache && rulesCache.get(url)
  if (saved && saved.until > Date.now()) return saved.rules
  let text = ''
  try {
    const doc = await read(url, { signal, allowEmpty: true, allowedHosts: [root.hostname] })
    if (doc.mime === 'text/html' && /<(?:html|!doctype)/i.test(doc.text))
      sourceError('Website trả HTML tại robots.txt. Kiểm tra URL nguồn.')
    text = doc.text
  } catch (e) {
    if (![404, GONE].includes(e.upstreamStatus))
      sourceError('Chưa đọc được robots.txt của website. ' + (e.publicMessage || ''), 502)
  }
  const rules = robotsParser(url, text)
  if (cache && text.length <= MAX_CACHE_TEXT) {
    if (rulesCache.size >= MAX_ORIGINS) rulesCache.delete(rulesCache.keys().next().value)
    rulesCache.set(url, { rules, until: Date.now() + RULE_TTL })
  }
  return rules
}
async function admit(url, rules, signal) {
  if (rules.isAllowed(url.href, BOT) === false)
    sourceError('Website không cho phép KenhStudio crawl đường dẫn này theo robots.txt.', 403)
  const spacing = (rules.getCrawlDelay(BOT) || 0) * TIME.second
  if (!spacing) return
  if (spacing >= DEADLINE) sourceError('Crawl-delay của website vượt thời gian đọc mỗi lượt.')
  const now = Date.now(),
    at = Math.max(now, nextRead.get(url.origin) || 0)
  if (at - now >= DEADLINE) sourceError('Website đang chờ lượt đọc theo crawl-delay.')
  for (const [key, expires] of nextRead) if (expires <= now) nextRead.delete(key)
  nextRead.set(url.origin, at + spacing)
  if (at > now) await pause(at - now, undefined, { signal })
}
export async function crawlPublicPage(source, { read = readDocument, signal: parent } = {}) {
  const deadline = AbortSignal.timeout(DEADLINE),
    signal = parent ? AbortSignal.any([parent, deadline]) : deadline
  const root = publisherUrl(source.locator)
  const rules = await rulesFor(root, read, signal)
  const beforeRequest = (url, requestSignal) => admit(url, rules, requestSignal)
  async function page(url, detail) {
    const doc = await read(url, { signal, allowedHosts: [root.hostname], beforeRequest })
    if (!['text/html', 'application/xhtml+xml'].includes(doc.mime))
      sourceError('Địa chỉ nguồn cần trả về HTML.')
    return parseHtmlPosts(doc.text, doc.url, { ...source.settings, detail })
  }
  const list = await page(root.href, false)
  const rows = new Map(
    list.rows.filter((r) => rules.isAllowed(r.url, BOT) !== false).map((r) => [r.externalId, r]),
  )
  let lastError
  const targets = list.links.filter(
    (url) => !rows.has(postKey(url)) && rules.isAllowed(url, BOT) !== false,
  )
  for (const url of targets.slice(0, MAX_DETAIL)) {
    if (rows.size >= source.settings.limit) break
    try {
      const item = await page(url, true)
      for (const row of item.rows)
        if (rules.isAllowed(row.url, BOT) !== false) rows.set(row.externalId, row)
    } catch (e) {
      signal.throwIfAborted()
      if (e.upstreamStatus === 429 || e.upstreamStatus === 503) throw e
      lastError = e
    }
  }
  if (!rows.size) {
    if (lastError) throw lastError
    sourceError(
      'Không tìm thấy bài có liên kết và ngày đăng trong HTML. Kiểm tra URL, tiền tố đường dẫn hoặc trang chỉ hiển thị bài sau khi chạy JavaScript.',
    )
  }
  return normalizeRows([...rows.values()], source.settings)
}
