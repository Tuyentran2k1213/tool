import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createPageTopics } from '../backend/automation/page-topics.mjs'
import { reactionBeats, chooseMusic } from '../media-worker/reel-style.mjs'
import { narration } from '../media-worker/comment-timing.mjs'
test('Page topic history recognises repeated events across feeds and separates Pages, workspaces and game versions', () => {
  const db = new DatabaseSync(':memory:')
  try {
    const topics = createPageTopics(db),
      first = { externalId: 'A', title: 'GTA 6 hoãn ngày phát hành!', topicKey: 'release-delay' }
    topics.remember('w', 'p', first)
    for (const row of [
      { externalId: 'B', title: 'Ngày phát hành GTA 6 lại bị hoãn' },
      { externalId: 'C', title: 'Rockstar dời lịch', topicKey: 'Release-Delay' },
      { ...first, title: 'Câu chữ khác' },
    ])
      assert.ok(topics.known('w', 'p', row))
    assert.equal(topics.known('w', 'p', { externalId: 'D', title: 'GTA 5 hoãn ngày phát hành' }), false)
    assert.equal(topics.known('w', 'second', first), false)
    assert.equal(topics.known('another', 'p', first), false)
  } finally {
    db.close()
  }
})
test('effects leave room between reactions, outro is a distinct narrator block, music is stable on retries', () => {
  const blocks = ['GTA', 'Hết hồn!', 'Haha', 'Bình luận', 'Cười xỉu 😂', 'Cuối']
  assert.deepEqual(reactionBeats(blocks), [
    { block: 1, type: 'shock' },
    { block: 4, type: 'laugh' },
  ])
  assert.deepEqual(reactionBeats(['Tin tai nạn', ...blocks.slice(1)]), [])
  const cues = narration([...Array(21).fill('Một.'), 'Hẹn gặp lại.'], true)
  assert.equal(cues.at(-1).label, 'Lời kết')
  assert.match(cues.at(-2).label, /20 \/ 20/)
  assert.equal(chooseMusic('mix', 'same'), chooseMusic('mix', 'same'))
})
