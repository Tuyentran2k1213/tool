import { id, fail, str, record, digest, tx } from '../storage.mjs'
import { LIMIT } from '../policy.mjs'
import { providerCatalog, validateSource } from '../sources/index.mjs'
import { cleanRecipe, nextCheck, POLICY } from './model.mjs'
import { canReadComments, isPinned } from '../sources/conversation-links.mjs'
import { aiProviders } from './ai.mjs'
import { hasRankedThreads } from '../sources/ranked-threads.mjs'
import { dailyPostTime } from './daily-threads.mjs'

export function createRepository(store, channels, media, clock, postQueue, backgrounds) {
  const { db } = store
  db.exec(`CREATE TABLE IF NOT EXISTS auto_sources(id TEXT PRIMARY KEY,wid TEXT,name TEXT,type TEXT,locator TEXT,settings TEXT,encrypted TEXT,rev INTEGER);
 CREATE INDEX IF NOT EXISTS auto_sources_workspace ON auto_sources(wid);
 CREATE TABLE IF NOT EXISTS auto_recipes(id TEXT PRIMARY KEY,wid TEXT,sourceId TEXT,spec TEXT,rev INTEGER,enabled INTEGER,nextAt INTEGER,lastStatus TEXT,lastDetail TEXT);
 CREATE TABLE IF NOT EXISTS auto_identities(recipeId TEXT PRIMARY KEY, bindings TEXT);
 CREATE TABLE IF NOT EXISTS auto_staged(mid TEXT PRIMARY KEY,wid TEXT,itemId TEXT,claim TEXT);
 CREATE TABLE IF NOT EXISTS auto_conversation_previews(pollId TEXT PRIMARY KEY,locator TEXT NOT NULL,recipeRev INTEGER,sourceRev INTEGER);
 CREATE TABLE IF NOT EXISTS auto_review_holds(itemId TEXT PRIMARY KEY);
 CREATE INDEX IF NOT EXISTS auto_due ON auto_recipes(enabled,nextAt);
 CREATE TABLE IF NOT EXISTS auto_polls(id TEXT PRIMARY KEY,wid TEXT,recipeId TEXT,status TEXT,detail TEXT,createdAt INTEGER,finishedAt INTEGER,lease INTEGER,claim TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS auto_pending ON auto_polls(recipeId) WHERE status IN ('queued','processing');
 CREATE INDEX IF NOT EXISTS auto_poll_history ON auto_polls(wid,createdAt);
 CREATE TABLE IF NOT EXISTS auto_items(id TEXT PRIMARY KEY,wid TEXT,recipeId TEXT,sourceKey TEXT,externalId TEXT,src TEXT,status TEXT,detail TEXT,title TEXT,targets TEXT,bindings TEXT,mediaUrl TEXT,subtitleUrl TEXT,postId TEXT,createdAt INTEGER,updatedAt INTEGER,recipeRev INTEGER,sourceRev INTEGER,lease INTEGER,claim TEXT,UNIQUE(recipeId,sourceKey,externalId));
 CREATE INDEX IF NOT EXISTS auto_work ON auto_items(status,createdAt);
 CREATE INDEX IF NOT EXISTS auto_history ON auto_items(wid,createdAt);
 CREATE TABLE IF NOT EXISTS auto_seen(recipeId TEXT,sourceKey TEXT,externalId TEXT,stamp INTEGER,PRIMARY KEY(recipeId,sourceKey,externalId));`)
  const byId = (table, wid, key) =>
    db.prepare('SELECT * FROM ' + table + ' WHERE wid=? AND id=?').get(wid, key)
  const required = (table, wid, key) =>
    byId(table, wid, str(key, 'ID', 64, true)) || fail(404, 'Không tìm thấy dữ liệu trong workspace.')
  const source = (wid, key) => required('auto_sources', wid, key)
  const recipe = (wid, key) => required('auto_recipes', wid, key)
  const item = (wid, key) => required('auto_items', wid, key)
  const scope = (wid, key) => 'automation-source:' + wid + ':' + key
  const secrets = (s) => store.unseal(s.encrypted, scope(s.wid, s.id))
  const describe = (s) => {
    const secretKeys = Object.keys(secrets(s))
    return {
      id: s.id,
      name: s.name,
      type: s.type,
      locator: s.locator,
      settings: JSON.parse(s.settings),
      secretKeys,
      rankedThreads: hasRankedThreads({ ...s, secretKeys }),
    }
  }
  const describeRecipe = (r) => ({
    ...JSON.parse(r.spec),
    id: r.id,
    nextAt: r.enabled && r.nextAt ? r.nextAt : null,
    lastStatus: r.lastStatus,
    lastDetail: r.lastDetail,
  })
  function saveSource(wid, b) {
    const old = b.id ? source(wid, b.id) : null,
      key = old?.id || id()
    const s = validateSource(b),
      p = providerCatalog.find((p) => p.id === s.type)
    if (old && old.type !== s.type) fail(400, 'Tạo nguồn mới khi đổi nền tảng.')
    if (
      ['publisher_rss', 'publisher_json', 'douyin_feed'].includes(s.type) &&
      [...new URL(s.locator).searchParams.keys()].some((key) =>
        /token|password|signature|credential|secret|api.?key/i.test(key),
      )
    )
      fail(400, 'Đặt token trong ô khóa nguồn. URL feed được hiển thị trong workspace.')
    const creds = old ? secrets(old) : {}
    for (const [k, v] of Object.entries(record(b.secrets))) {
      if (!p.secretKeys.includes(k)) fail(400, 'Khóa không thuộc loại nguồn này.')
      if (v === null) delete creds[k]
      else if (v) creds[k] = str(v, 'khóa nguồn', LIMIT.secretLength, true)
    }
    // Credentials for a private publisher must never follow a changed host.
    if (
      old &&
      s.locator !== old.locator &&
      old.locator.startsWith('https:') &&
      new URL(s.locator).origin !== new URL(old.locator).origin &&
      !b.secrets?.feedToken
    )
      delete creds.feedToken
    db.prepare('INSERT OR REPLACE INTO auto_sources VALUES(?,?,?,?,?,?,?,?)').run(
      key,
      wid,
      str(b.name, 'tên nguồn', LIMIT.nameLength, true),
      s.type,
      s.locator,
      JSON.stringify(s.settings),
      store.seal(creds, scope(wid, key)),
      (old?.rev || 0) + 1,
    )
    return { id: key }
  }
  function saveRecipe(wid, b) {
    const old = b.id ? recipe(wid, b.id) : null,
      key = old?.id || id(),
      spec = cleanRecipe(b, channels, wid),
      s = source(wid, spec.sourceId)
    if (spec.enabled && spec.timing === 'account_slots') {
      for (const aid of new Set(spec.targets.map((t) => t.accountId))) postQueue.nextAvailable(wid, aid)
    }
    if (spec.media.template === 'thread_comments') {
      if (!canReadComments(s.type)) fail(400, 'Chọn nguồn có hỗ trợ đọc bình luận.')
      if (!spec.targets.every((t) => ['video', 'shorts', 'reel'].includes(t.format)))
        fail(400, 'Mỗi tài khoản đích cần chọn Video, Shorts hoặc Reel.')
      if (spec.media.stickerId && !media.get(wid, spec.media.stickerId)?.mime.startsWith('image/'))
        fail(400, 'Chọn ảnh nhãn dán đã tải lên trong workspace này.')
      if (spec.media.backgroundMode) backgrounds.validate(spec.media)
      else if (!media.get(wid, spec.media.backgroundId)?.mime.startsWith('video/'))
        fail(400, 'Tải video nền vào workspace này.')
      if (
        ['threads_account', 'threads_search', 'threads_post', 'threads_link'].includes(s.type) &&
        spec.media.commentOrder === 'reactions' &&
        !describe(s).rankedThreads
      )
        fail(
          400,
          'Nguồn API cung cấp thứ tự trả lời. Để xếp theo số tương tác, chọn nguồn bài tự chọn và nhập số thực tế.',
        )
    }
    if (spec.media.minComments && spec.approval !== 'review')
      fail(400, 'Mẫu Reel hằng ngày yêu cầu duyệt trước khi xếp lịch.')
    if (
      spec.media.minComments &&
      (!describe(s).rankedThreads ||
        spec.media.commentOrder !== 'reactions' ||
        spec.frequency === 'watch')
    )
      fail(
        400,
        'Quy trình lọc từ 10 bình luận cần nguồn Threads có lượt tim, xếp theo lượt tim và kiểm tra theo lịch.',
      )
    if (isPinned(s.type) && spec.frequency === 'watch')
      fail(400, 'Bài tự chọn dùng lịch ngày, theo chu kỳ hoặc chạy ngay.')
    if (spec.frequency === 'watch') {
      spec.rank = 'latest'
      if (
        spec.enabled &&
        !db.prepare('SELECT 1 FROM watch_sources WHERE wid=? AND sid=?').get(wid, s.id)
      )
        fail(400, 'Hãy chọn theo dõi nguồn này trong mục Theo dõi trước khi bật quy trình.')
    }
    if (
      !(describe(s).rankedThreads && ['hot', 'random', 'oldest'].includes(spec.rank)) &&
      !providerCatalog.find((p) => p.id === s.type).ranking.includes(spec.rank)
    )
      fail(400, 'Nguồn chưa hỗ trợ cách xếp hạng này.')
    if (spec.aiProvider !== 'none' && !aiProviders.some((p) => p.id === spec.aiProvider))
      fail(400, 'Nhà cung cấp AI không hợp lệ.')
    for (const mid of [spec.media.originalId, spec.media.stemId].filter(Boolean))
      if (!media.get(wid, mid)) fail(404, 'Không tìm thấy tệp trong workspace.')
    tx(db, () => {
      db.prepare('INSERT OR REPLACE INTO auto_recipes VALUES(?,?,?,?,?,?,?,?,?)').run(
        key,
        wid,
        s.id,
        JSON.stringify(spec),
        (old?.rev || 0) + 1,
        Number(spec.enabled),
        nextCheck(clock(), spec),
        old?.lastStatus || '',
        old?.lastDetail || '',
      )
      if (old)
        db.prepare(
          "UPDATE auto_polls SET status='cancelled',detail=?,finishedAt=? WHERE recipeId=? AND status='queued'",
        ).run('Quy trình đã được cập nhật.', clock(), key)
      db.prepare('INSERT OR REPLACE INTO auto_identities VALUES(?,?)').run(
        key,
        JSON.stringify(spec.targets.map((t) => channels.get(wid, t.accountId).bindingKey)),
      )
    })
    return { id: key }
  }
  const sourceKey = (s) => digest(JSON.stringify([s.id, s.type, s.locator]))
  function state(wid) {
    const all = (t) => db.prepare('SELECT * FROM ' + t + ' WHERE wid=? ORDER BY rowid DESC').all(wid)
    return {
      sources: all('auto_sources').map(describe),
      recipes: all('auto_recipes').map(describeRecipe),
      sourceTypes: providerCatalog,
      runs: db
        .prepare(
          "SELECT id,recipeId,title,json_extract(src,'$.url') sourceUrl,status,detail,targets,mediaUrl,subtitleUrl,postId,createdAt,updatedAt,EXISTS(SELECT 1 FROM plan_rules p WHERE p.recipe=i.recipeId AND json_extract(p.spec,'$.active')=1) AS planned,(recipeRev<>(SELECT rev FROM auto_recipes WHERE id=i.recipeId) OR sourceRev<>(SELECT s.rev FROM auto_recipes r JOIN auto_sources s ON s.id=r.sourceId WHERE r.id=i.recipeId)) AS outdated FROM auto_items i WHERE wid=? ORDER BY createdAt DESC,rowid DESC LIMIT ?",
        )
        .all(wid, POLICY.recentRows)
        .map((r) => {
          const targets = JSON.parse(r.targets)
          return {
            ...r,
            targets,
            outdated: Boolean(r.outdated),
            ...(r.status === 'review' && targets[0]?.rankedCommentCount
              ? { suggestedAt: dailyPostTime(clock()) }
              : {}),
          }
        }),
      polls: db
        .prepare(
          'SELECT id,recipeId,status,detail,createdAt,finishedAt FROM auto_polls WHERE wid=? ORDER BY createdAt DESC,rowid DESC LIMIT ?',
        )
        .all(wid, POLICY.recentRows),
    }
  }
  return {
    state,
    source,
    recipe,
    item,
    secrets,
    describe,
    describeRecipe,
    saveRecipe,
    saveSource,
    sourceKey,
  }
}
