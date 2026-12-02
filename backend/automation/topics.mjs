import { fail, str } from '../storage.mjs'

const MAX_LIST = 24,
  MAX_TERM = 64,
  MAX_FIELD = 1600
export const foldTopic = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function matchesKeywords(keywords, row) {
  if (!keywords.length) return true
  const text = ' ' + foldTopic([row.title, row.body].filter(Boolean).join(' ')) + ' '
  return keywords.some((word) => text.includes(' ' + foldTopic(word) + ' '))
}
const split = (raw) =>
  (raw || '')
    .split(/[,\n]/u)
    .map((part) => part.trim())
    .filter(Boolean)
const tagPattern = /^#[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*$/u
const tagKey = (value) => value.normalize('NFC').toLowerCase()
function list(raw, tags) {
  const input = split(str(raw, 'danh sách chủ đề hoặc hashtag', MAX_FIELD))
  if (input.length > MAX_LIST) fail(400, 'Mỗi ô nhận tối đa 24 mục.')
  const unique = new Map()
  for (const part of input) {
    const term = (tags && !part.startsWith('#') ? '#' + part : part).normalize('NFC')
    if (term.length > MAX_TERM || !(tags ? tagPattern.test(term) : foldTopic(term)))
      fail(400, 'Kiểm tra từ khóa hoặc hashtag. Mỗi mục tối đa 64 ký tự, hashtag viết liền.')
    unique.set(tags ? tagKey(term) : foldTopic(term), term)
  }
  return str([...unique.values()].join(', '), 'danh sách chủ đề hoặc hashtag', MAX_FIELD)
}
export function topicSettings(input) {
  return {
    keywords: list(input.keywords, false),
    sourceTags: list(input.sourceTags, true),
    outputTags: list(input.outputTags, true),
  }
}
function tagsIn(text) {
  // Ignore URL fragments and match whole Unicode hashtags.
  const words = String(text)
    .replace(/https?:\/\/\S+/giu, ' ')
    .matchAll(/(?:^|[^\p{L}\p{M}\p{N}_#])(#(?:[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*))/gu)
  return new Set(Array.from(words, (match) => tagKey(match[1])))
}
export function acceptsTopic(target, item) {
  if (!matchesKeywords(split(target.keywords), item)) return false
  if (!target.sourceTags) return true
  const found = tagsIn([item.title, item.body].join(' '))
  return split(target.sourceTags).every((tag) => found.has(tagKey(tag)))
}
export function withOutputTags(body, target) {
  if (!target.outputTags) return body
  const found = tagsIn(body)
  const missing = split(target.outputTags).filter((tag) => !found.has(tagKey(tag)))
  return missing.length ? [body.trimEnd(), missing.join(' ')].join('\n\n') : body
}
