import { check, limits } from './runtime.mjs'

const sentenceParser = new Intl.Segmenter('vi', { granularity: 'sentence' })
const cardLength = 92
const gap = { intro: 0.2, clause: 0.16, sentence: 0.34, question: 0.47, block: 0.72 }
export function narration(blocks, hasOutro = false) {
  check(
    Array.isArray(blocks) &&
      blocks.length >= 2 &&
      blocks.length <= (hasOutro ? 22 : 21) &&
      blocks.every((s) => typeof s === 'string' && s.trim()),
    'Cần chủ đề và từ 1 đến 20 bình luận.',
  )
  check(blocks.join('').length <= limits.text, 'Kịch bản vượt 24.000 ký tự.')
  const phrases = []
  for (const [i, block] of blocks.entries()) {
    const label =
      hasOutro && i === blocks.length - 1
        ? 'Lời kết'
        : i
          ? 'Bình luận ' + i + ' / ' + (blocks.length - 1 - Number(hasOutro))
          : 'Chủ đề'
    let first = true
    for (const { segment } of sentenceParser.segment(block)) {
      let line = ''
      const flush = () => {
        if (!line) return
        phrases.push({ text: line, label, block: i, blockStart: first })
        first = false
        line = ''
      }
      for (const word of segment.trim().split(/\s+/u)) {
        check(
          word.length <= cardLength,
          'Một từ quá dài để hiển thị trên thẻ. Kiểm tra lại liên kết hoặc văn bản nguồn.',
        )
        if (
          line &&
          (line.length + word.length + 1 > cardLength ||
            (/[,;:，；：]$/u.test(line) && line.length >= 24))
        )
          flush()
        line = line ? line + ' ' + word : word
      }
      flush()
    }
  }
  check(phrases.length <= limits.cues, 'Kịch bản quá dài. Giảm số bình luận hoặc chọn bài ngắn hơn.')
  return phrases
}
export function narrationTimeline(phrases, durations) {
  check(
    Array.isArray(durations) &&
      durations.length === phrases.length &&
      durations.every((n) => Number.isFinite(n) && n >= 0.05),
    'Thời lượng giọng đọc không hợp lệ.',
  )
  let cursor = 0
  return phrases.map((p, i) => {
    const prev = phrases[i - 1]?.text || ''
    const pause = !i
      ? gap.intro
      : p.blockStart
        ? gap.block
        : /[?!？！][”"’)]?$/u.test(prev)
          ? gap.question
          : /[.。…!][”"’)]?$/u.test(prev)
            ? gap.sentence
            : gap.clause
    const start = cursor + pause,
      end = start + durations[i]
    cursor = end
    return { start, end, text: p.text, label: p.label, block: p.block }
  })
}
