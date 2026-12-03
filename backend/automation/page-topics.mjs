import { parsePostLink } from '../sources/conversation-links.mjs'
const maxWords = 40,
  minShared = 3,
  minOverlap = 0.75
const stop = new Set(
  'và là của ở cho với về từ khi thì mà này đó các những một được đang đã sẽ lại bị the a an of on in and is to for'.split(
    ' ',
  ),
)
const fold = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
function signature(row) {
  const text = String(row.title || row.body || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/https?:\/\/\S+/gu, ' ')
    .trim()
  const tokens = text.match(/[\p{L}\p{N}]+/gu) || []
  const words = [...new Set(tokens.filter((t) => !stop.has(t)).map(fold))].slice(0, maxWords).sort()
  const key = words.join(' ') || text
  const numbers = words.filter((word) => /\d/.test(word)).join(' ')
  const supplied =
    typeof row.topicKey === 'string'
      ? row.topicKey.normalize('NFKC').trim().toLowerCase().slice(0, 200)
      : ''
  return { key, words, numbers, supplied }
}
export function createPageTopics(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS daily_page_topics(
    id INTEGER PRIMARY KEY, wid TEXT NOT NULL, page TEXT NOT NULL, postKey TEXT NOT NULL,
    supplied TEXT NOT NULL, signature TEXT NOT NULL, numbers TEXT NOT NULL, wordCount INTEGER NOT NULL,
    UNIQUE(wid,page,postKey), UNIQUE(wid,page,signature));
    CREATE UNIQUE INDEX IF NOT EXISTS daily_topic_keys ON daily_page_topics(wid,page,supplied) WHERE supplied<>'';
    CREATE TABLE IF NOT EXISTS daily_topic_words(wid TEXT NOT NULL,page TEXT NOT NULL,word TEXT NOT NULL,topic INTEGER NOT NULL,
    PRIMARY KEY(wid,page,word,topic)) WITHOUT ROWID;`)
  const exact = db.prepare(
    "SELECT 1 FROM daily_page_topics WHERE wid=? AND page=? AND (postKey=? OR signature=? OR (supplied<>'' AND supplied=?)) LIMIT 1",
  )
  const near =
    db.prepare(`SELECT t.wordCount,COUNT(*) AS shared FROM daily_topic_words w JOIN daily_page_topics t ON t.id=w.topic
     WHERE w.wid=? AND w.page=? AND w.word IN (SELECT value FROM json_each(?)) AND t.numbers=?
     GROUP BY t.id HAVING COUNT(*)>=?`)
  function known(wid, page, row) {
    const s = signature(row)
    if (exact.get(wid, page, row.externalId, s.key, s.supplied)) return true
    return (
      s.words.length >= minShared &&
      near
        .all(wid, page, JSON.stringify(s.words), s.numbers, minShared)
        .some(({ wordCount, shared }) => shared / (s.words.length + wordCount - shared) >= minOverlap)
    )
  }
  // Call inside the same write transaction that claims the article for its destination.
  function remember(wid, page, row) {
    const s = signature(row)
    const result = db
      .prepare(
        'INSERT OR IGNORE INTO daily_page_topics(wid,page,postKey,supplied,signature,numbers,wordCount) VALUES(?,?,?,?,?,?,?)',
      )
      .run(wid, page, row.externalId, s.supplied, s.key, s.numbers, s.words.length)
    if (result.changes) {
      const wordInsert = db.prepare('INSERT INTO daily_topic_words VALUES(?,?,?,?)')
      for (const word of s.words) wordInsert.run(wid, page, word, result.lastInsertRowid)
    }
  }
  // Seed the index once when a Page first enables this preset, including previously scheduled Threads Reels.
  function seed(wid, page) {
    db.exec('CREATE TABLE IF NOT EXISTS daily_topic_seed(wid TEXT,page TEXT,PRIMARY KEY(wid,page))')
    if (!db.prepare('INSERT OR IGNORE INTO daily_topic_seed VALUES(?,?)').run(wid, page).changes) return
    const previous =
      db.prepare(`SELECT p.title,p.source_url FROM posts p WHERE workspace_id=? AND scheduled_at IS NOT NULL AND
       EXISTS(SELECT 1 FROM json_each(p.targets) t WHERE t.value->>'accountId'=? AND t.value->>'format'='reel')`)
    for (const p of previous.iterate(wid, page)) {
      let link
      try {
        link = parsePostLink(p.source_url, 'threads')
      } catch {
        continue
      }
      if (p.title) remember(wid, page, { externalId: link.id, title: p.title })
    }
  }
  return { known, remember, seed }
}
