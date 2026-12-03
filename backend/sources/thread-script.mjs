import { sourceError } from './network.mjs'

export const commentLimit = Object.freeze({ short: 10, long: 20, candidates: 100, text: 24000 })
export const parseReplies = (input) =>
  input
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => {
      const match = /^(\d+)\s*\|\s*(.*)$/u.exec(line.trim())
      if (match && (!Number.isSafeInteger(Number(match[1])) || !match[2]))
        sourceError('Kiểm tra số tương tác và nội dung của từng dòng bình luận.')
      const text = match ? match[2] : line.trim()
      const named = /^@([\p{L}\p{N}_.-]+)\s*\|\s*(.+)$/u.exec(text)
      return {
        text: named ? named[2] : text,
        ...(match ? { score: Number(match[1]) } : {}),
        ...(named ? { author: named[1] } : {}),
      }
    })

export function selectComments(topic, replies, count, order, minLikes) {
  if (!topic?.trim()) sourceError('Bài này thiếu nội dung chữ để đọc chủ đề.')
  const rows = replies.filter((r) => typeof r.text === 'string' && r.text.trim())
  if (order === 'reactions') {
    if (minLikes === undefined && !rows.some((r) => Number.isSafeInteger(r.score)))
      sourceError('Thiếu số tương tác. Chọn thứ tự nguồn hoặc nhập nguyên văn kèm số liệu thực tế.')
    rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  }
  const unique = new Set(),
    ids = new Set(),
    selected = []
  for (const row of rows) {
    if (order === 'reactions' && (!Number.isSafeInteger(row.score) || row.score < (minLikes ?? 0)))
      continue
    const key = row.text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi')
    if (unique.has(key) || (row.id && ids.has(row.id))) continue
    unique.add(key)
    ids.add(row.id)
    selected.push({ ...row, text: row.text.trim() })
    if (selected.length >= count) break
  }
  if (!selected.length && minLikes === undefined)
    sourceError('Chưa có bình luận chữ phù hợp để dựng video.')
  return selected
}
export function commentBlocks(topic, replies, count, order) {
  return [topic.trim(), ...selectComments(topic, replies, count, order).map((r) => r.text)]
}
