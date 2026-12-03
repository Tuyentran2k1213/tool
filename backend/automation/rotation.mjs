import { randomInt } from 'node:crypto'
export function shuffle(ids, last) {
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  if (ids.length > 1 && ids.at(-1) === last) [ids[0], ids[ids.length - 1]] = [ids.at(-1), ids[0]]
  return ids
}
