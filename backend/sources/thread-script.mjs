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
      return match ? { text: match[2], score: Number(match[1]) } : { text: line.trim() }
    })

export function commentBlocks(topic, replies, count, order) {
  if (!topic?.trim()) sourceError('Bài này thiếu nội dung chữ để đọc chủ đề.')
  const rows = replies.filter((r) => typeof r.text === 'string' && r.text.trim())
  if (order === 'reactions') {
    if (!rows.some((r) => Number.isSafeInteger(r.score)))
      sourceError(
        'Thiếu số tương tác. Nhập số thực tế ở nguồn “Threads · bài tự chọn”, hoặc chọn thứ tự nguồn.',
      )
    rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  }
  const unique = new Set(),
    ids = new Set(),
    blocks = [topic.trim()]
  for (const row of rows) {
    if (order === 'reactions' && !Number.isSafeInteger(row.score)) continue
    const key = row.text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi')
    if (unique.has(key) || (row.id && ids.has(row.id))) continue
    unique.add(key)
    ids.add(row.id)
    blocks.push(row.text.trim())
    if (blocks.length > count) break
  }
  if (blocks.length < 2) sourceError('Chưa có bình luận chữ phù hợp để dựng video.')
  return blocks
}
