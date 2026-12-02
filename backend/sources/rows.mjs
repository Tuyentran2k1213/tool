import { LIMIT } from '../policy.mjs'
import { facebookId } from './facebook-video.mjs'
const CUE_TEXT_LIMIT = 1600
const TEXT_LIMIT = 30_000
const ID_LIMIT = 512
const ROW_LIMIT = 100
const CUE_LIMIT = 1500
const clean = (value, max = TEXT_LIMIT) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
export function plainText(value) {
  return clean(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<(?:br\s*\/?|\/p|\/div)>/gi, '\n')
    .replace(/<[^>\n]{1,500}>/g, '')
    .replace(
      /&(?:amp|lt|gt|quot|apos|nbsp);/g,
      (s) =>
        ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' })[s],
    )
    .trim()
}
export function displayUrl(value) {
  if (typeof value !== 'string' || !value || value.length > LIMIT.urlLength) return ''
  try {
    const u = new URL(value)
    return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''
  } catch {
    return ''
  }
}
export function hasScore(value) {
  return (
    (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
    Number.isFinite(Number(value)) &&
    Number(value) >= 0
  )
}
export function normalizeRows(rows, { limit, order }, keepRank = false) {
  const seen = new Set(),
    out = []
  for (const r of rows.slice(0, ROW_LIMIT)) {
    const externalId =
        typeof r.externalId === 'string' || Number.isSafeInteger(r.externalId)
          ? clean(String(r.externalId), ID_LIMIT)
          : '',
      url = displayUrl(r.url)
    const body = clean(r.body),
      title = clean(r.title, LIMIT.titleLength) || body.split('\n')[0]?.slice(0, LIMIT.titleLength)
    if (!externalId || seen.has(externalId) || !title) continue
    const stamp = r.publishedAt ? Date.parse(r.publishedAt) : NaN
    const row = {
      externalId,
      title,
      body,
      url,
      publishedAt: Number.isFinite(stamp) ? new Date(stamp).toISOString() : null,
    }
    if (facebookId(r.facebookVideoId)) row.facebookVideoId = r.facebookVideoId
    if (keepRank) row.providerRank = out.length + 1
    if (hasScore(r.score)) row.score = Number(r.score)
    for (const k of ['mediaUrl', 'stemUrl', 'imageUrl']) if (displayUrl(r[k])) row[k] = displayUrl(r[k])
    if (row.mediaUrl && r.mediaMime) row.mediaMime = clean(r.mediaMime, 100)
    if (r.transcript) row.transcript = clean(r.transcript)
    if (r.transcriptLanguage && /^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(r.transcriptLanguage))
      row.transcriptLanguage = r.transcriptLanguage
    if (Array.isArray(r.cues) && r.cues.length <= CUE_LIMIT) {
      const cues = r.cues.map((c) => ({
        start: c?.start,
        end: c?.end,
        text: clean(c?.text, CUE_TEXT_LIMIT),
      }))
      if (
        cues.every(
          (c, i) =>
            Number.isFinite(c.start) &&
            Number.isFinite(c.end) &&
            c.start >= 0 &&
            c.end > c.start &&
            c.text &&
            (!i || c.start >= cues[i - 1].start),
        )
      )
        row.cues = cues
    }
    seen.add(externalId)
    out.push(row)
  }
  if (!keepRank)
    out.sort(
      (a, b) =>
        (order === 'hot' ? (b.score ?? -1) - (a.score ?? -1) : 0) ||
        (b.publishedAt || '').localeCompare(a.publishedAt || ''),
    )
  return out.slice(0, limit)
}
