import { fail } from '../storage.mjs'
const MAX_CUES = 120,
  MAX_TEXT = 600,
  HOUR = 3600,
  MINUTE = 60,
  SECOND = 1000
const stamp = /^(\d{2}):([0-5]\d):([0-5]\d)[,.](\d{3})$/
function seconds(value) {
  const match = stamp.exec(value)
  if (!match) fail(400, 'Mốc thời gian SRT cần có dạng 00:00:01,000.')
  const [, h, m, s, ms] = match.map(Number)
  return h * HOUR + m * MINUTE + s + ms / SECOND
}
export function readVietnameseSrt(raw) {
  const blocks = raw
    .trim()
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
  if (blocks.length > MAX_CUES) fail(400, 'Phụ đề vượt 120 đoạn.')
  let last = 0
  return blocks.map((block) => {
    const lines = block.split('\n')
    if (/^\d+$/.test(lines[0].trim())) lines.shift()
    const times = lines
      .shift()
      .trim()
      .split(/\s+-->\s+/)
    if (times.length !== 2) fail(400, 'Dòng thời gian SRT cần có hai mốc cách nhau bằng -->.')
    const [start, end] = times.map(seconds)
    const text = lines.join(' ').trim()
    if (start < last || end <= start || !text || text.length > MAX_TEXT)
      fail(400, 'Kiểm tra thứ tự, thời lượng và nội dung từng đoạn SRT.')
    last = end
    return { start, end, text }
  })
}
