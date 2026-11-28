import { load } from 'cheerio/slim'
import { sourceError } from './network.mjs'
import { plainText } from './rows.mjs'

const POST_TYPE =
  /^(?:(?:News|Tech|Scholarly)?Article|BlogPosting|SocialMediaPosting|DiscussionForumPosting|VideoObject)$/
const CARD = 'article, [role="article"], .tgme_widget_message'
const HEADLINE = 'h1,h2,h3,h4,[itemprop="headline"]'
const DATE = 'time[datetime],[itemprop="datePublished"]'
const LINK = 'a[rel~="bookmark"],.tgme_widget_message_date,h1 a,h2 a,h3 a,h4 a,a:has(time[datetime])'
const JS_LIMIT = 1500
const scalar = (value) => (typeof value === 'string' ? value.trim() : '')
function webUrl(value, base) {
  if (!scalar(value)) return ''
  try {
    if (value.trim().startsWith('#')) return ''
    const u = new URL(value, base)
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return ''
    for (const k of [...u.searchParams.keys()]) {
      if (/token|signature|password|credential|secret|api.?key/i.test(k)) return ''
      if (/^utm_|^(fbclid|gclid)$/i.test(k)) u.searchParams.delete(k)
    }
    u.hash = ''
    return u.href
  } catch {
    return ''
  }
}
export function postKey(url) {
  const u = new URL(url)
  return u.origin + u.pathname.replace(/\/$/, '') + u.search
}
function structured($, visit) {
  let budget = JS_LIMIT
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    let val
    try {
      val = JSON.parse($(el).text())
    } catch {
      continue
    }
    const queue = [val]
    while (queue.length && budget-- > 0) {
      const n = queue.pop()
      if (!n || typeof n !== 'object') continue
      if (Array.isArray(n)) {
        for (let i = Math.min(n.length, budget) - 1; i >= 0; i--) queue.push(n[i])
        continue
      }
      visit(n)
      for (const key of ['@graph', 'itemListElement', 'item', 'mainEntity', 'blogPost', 'hasPart'])
        if (n[key]) queue.push(n[key])
    }
    if (budget <= 0) break
  }
}
export function parseHtmlPosts(
  html,
  base,
  { pathPrefix = '', detail = false, cardSelector, linkSelector, dateSelector, bodySelector } = {},
) {
  const $ = load(html),
    rows = new Map(),
    links = new Set(),
    origin = new URL(base).origin
  const urlFor = (value) => {
    const url = webUrl(value, base)
    return url && new URL(url).origin === origin && new URL(url).pathname.startsWith(pathPrefix)
      ? url
      : ''
  }
  const addLink = (value) => {
    const url = urlFor(value)
    if (url && postKey(url) !== postKey(base)) links.add(url)
  }
  function add(raw) {
    const url = urlFor(raw.url)
    if (!url || !Number.isFinite(Date.parse(raw.publishedAt))) return
    const title = plainText(scalar(raw.title) || scalar(raw.body)),
      body = plainText(scalar(raw.body))
    if (!title) return
    const key = postKey(url)
    if (detail && key !== postKey(base) && key !== postKey(canonical)) return
    const old = rows.get(key)
    if (!old)
      rows.set(key, {
        externalId: key,
        url,
        title,
        body,
        publishedAt: raw.publishedAt,
        imageUrl: webUrl(raw.image, base),
      })
    else if (body.length > old.body.length) old.body = body
  }
  const meta = (key) =>
    $('meta[property="' + key + '"],meta[name="' + key + '"]')
      .first()
      .attr('content')
  const canonical =
    webUrl($('link[rel="canonical"]').first().attr('href') || meta('og:url'), base) || base
  const isArticle = meta('og:type') === 'article'
  const heading = $('title').first().text().trim()
  if (
    /^(just a moment|access denied|log in|login|sign in|đăng nhập)(\b|\s|$)/i.test(heading) ||
    /\/(?:login|checkpoint|i\/flow\/login)(?:\/|$)/.test(new URL(base).pathname)
  )
    sourceError('Trang trả về màn hình đăng nhập hoặc xác minh truy cập.')
  const custom = !!cardSelector && !detail
  if (!custom)
    structured($, (n) => {
      const types = [].concat(n['@type'] || []).map((t) => scalar(t).split('/').pop())
      const id =
        n.url?.['@id'] || n.url || n.mainEntityOfPage?.['@id'] || n.mainEntityOfPage || n['@id']
      if (types.includes('ListItem')) addLink(n.item?.url || n.item?.['@id'] || n.item || n.url)
      if (!types.some((t) => POST_TYPE.test(t))) return
      const url = scalar(id) || (detail || isArticle ? canonical : '')
      addLink(url)
      add({
        url,
        title: n.headline || n.name,
        body: n.articleBody || n.text || n.description,
        publishedAt: n.datePublished || n.uploadDate,
        image: [].concat(n.image || n.thumbnailUrl || []).map((i) => i?.url || i)[0],
      })
    })
  $('script,style,noscript,template,nav,footer').remove()
  function card(el, single) {
    const item = $(el),
      a = item.find(custom ? linkSelector || 'a[href]' : LINK).first(),
      title = item.find(HEADLINE).first().text(),
      date = item.find(custom ? dateSelector || DATE : DATE).first()
    const url = single ? canonical : a.attr('href')
    addLink(url)
    const body =
      item
        .find((custom && bodySelector) || '[itemprop="articleBody"],.tgme_widget_message_text')
        .first()
        .text() ||
      item
        .find('p')
        .map((_, p) => $(p).text())
        .get()
        .join('\n')
    add({
      url,
      title: title || (custom ? a.text() : '') || body || a.text(),
      body,
      publishedAt:
        date.attr('datetime') ||
        date.attr('content') ||
        (custom && (date.attr('title') || date.text().trim())),
      image: item.find('img[src]').first().attr('src'),
    })
  }
  const cards = $(custom ? cardSelector : CARD)
  cards.each((_, el) => card(el, !custom && cards.length === 1 && (detail || isArticle)))
  const content = $('article,main').first()
  const singleDate =
    meta('article:published_time') || (detail || isArticle ? $(DATE).first().attr('datetime') : '')
  if (!custom && singleDate)
    add({
      url: canonical,
      title: meta('og:title') || $('h1').first().text() || heading,
      body:
        content
          .find('p')
          .map((_, p) => $(p).text())
          .get()
          .join('\n') ||
        meta('og:description') ||
        meta('description'),
      publishedAt: singleDate,
      image: meta('og:image'),
    })
  if (!detail && !custom) {
    const headings =
      'main h2 a,main h3 a,main a:has(h2),main a:has(h3),h2.entry-title a,a[class$="-title"],a[rel~="bookmark"]'
    $(headings).each((_, el) => addLink($(el).attr('href')))
    if (pathPrefix) $('a[href]').each((_, el) => addLink($(el).attr('href')))
  }
  return { rows: [...rows.values()], links: [...links] }
}
