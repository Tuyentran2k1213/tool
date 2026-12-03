import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export function voiceSample(name) {
  const id = createHash('sha256').update(name).digest('hex')
  const file = fileURLToPath(new URL('./voice-samples/' + id + '.mp3', import.meta.url))
  return existsSync(file) ? file : undefined
}
export const musicTracks = { keys: 'Phím ấm', guitar: 'Hiên chiều', clouds: 'Mây trôi' }
export const reelEndings = [
  'Còn bạn, bạn nghĩ sao? Kể mình nghe ở phần bình luận nhé.',
  'Mình đọc đến đây thôi. Hẹn bạn ở câu chuyện ngày mai.',
  'Nếu là bạn, bạn sẽ chọn cách nào?',
]
export const dailyStyle = { screenMode: 'prefer', music: 'mix', memes: true, outro: reelEndings[0] }
export const musicFile = (id) =>
  Object.hasOwn(musicTracks, id)
    ? fileURLToPath(new URL('./music/' + id + '.mp3', import.meta.url))
    : undefined
export function chooseMusic(choice, seed) {
  if (choice !== 'mix') return Object.hasOwn(musicTracks, choice) ? choice : ''
  const tracks = Object.keys(musicTracks)
  return tracks[createHash('sha256').update(seed).digest().readUInt32BE(0) % tracks.length]
}
export function reactionBeats(blocks) {
  const events = []
  let previous = -3
  for (let block = 1; block < blocks.length - 1 && events.length < 2; block++) {
    if (block - previous < 3) continue
    const text = blocks[block]
    if (/tang lễ|qua đời|tử vong|mất mạng|tai nạn|bạo lực|tự tử/iu.test(blocks[0] + ' ' + text))
      continue
    const type = /😂|🤣|haha|hài quá|cười xỉu|cười sặc/iu.test(text)
      ? 'laugh'
      : /😱|🤯|không thể tin|hết hồn|sốc thật|trời ơi/iu.test(text)
        ? 'shock'
        : ''
    if (type) {
      events.push({ block, type })
      previous = block
    }
  }
  return events
}
