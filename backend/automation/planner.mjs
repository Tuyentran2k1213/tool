import { str, tx, fail } from '../storage.mjs'
import { LIMIT, TIME } from '../policy.mjs'
import { dayKey, integer, POLICY } from './model.mjs'

const DAYS = 7,
  HOURS_PER_DAY = 24,
  HOUR = TIME.day / HOURS_PER_DAY,
  MAX_TIMES = 8,
  MAX_KEYWORDS = 24,
  MAX_BATCH = 30,
  POOL = 200,
  MAX_RULES = 32
const fold = (v) =>
  String(v || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
function matches(rule, row) {
  const text = ' ' + fold(row.title + ' ' + (row.body || '')) + ' '
  return !rule.keywords.length || rule.keywords.some((k) => text.includes(' ' + fold(k) + ' '))
}
function values(raw, max, length, label) {
  if (!Array.isArray(raw) || raw.length > max) fail(400, 'Kiểm tra danh sách ' + label + '.')
  return [...new Set(raw.map((v) => str(v, label, length, true)))]
}
function slots(times, now) {
  const start = Date.parse(dayKey(now) + 'T00:00:00+07:00'),
    list = []
  for (let day = 0; day < DAYS; day++)
    for (const time of times) {
      const at = start + day * TIME.day + Date.parse('1970-01-01T' + time + ':00Z')
      if (at > now) list.push(at)
    }
  return list
}
export function createPlanner({ db, repo, clock }) {
  db.exec(`CREATE TABLE IF NOT EXISTS plan_rules(wid TEXT,recipe TEXT PRIMARY KEY,spec TEXT NOT NULL,rev INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS plan_workspace ON plan_rules(wid);
 CREATE TABLE IF NOT EXISTS plan_entries(wid TEXT,item TEXT PRIMARY KEY,recipe TEXT,topic TEXT,at INTEGER);
 CREATE INDEX IF NOT EXISTS plan_post_link ON auto_items(wid,postId);
 CREATE INDEX IF NOT EXISTS plan_calendar ON plan_entries(wid,at);
 CREATE INDEX IF NOT EXISTS plan_candidates ON auto_items(recipeId,status,createdAt DESC);`)
  const rule = (wid, recipe) => {
    const r = db.prepare('SELECT spec,rev FROM plan_rules WHERE wid=? AND recipe=?').get(wid, recipe)
    return r ? { ...JSON.parse(r.spec), rev: r.rev } : null
  }
  const rules = (wid) =>
    db
      .prepare('SELECT recipe,spec,rev FROM plan_rules WHERE wid=? ORDER BY recipe')
      .all(wid)
      .map((r) => ({ ...JSON.parse(r.spec), recipeId: r.recipe, rev: r.rev }))
  const entry = (wid, id) =>
    db.prepare('SELECT at,topic FROM plan_entries WHERE wid=? AND item=?').get(wid, id)
  function save(wid, b, userId) {
    const r = repo.recipe(wid, b.recipeId),
      old = rule(wid, r.id)
    if ((old?.rev || 0) !== b.rev) fail(409, 'Chủ đề đã thay đổi. Mở lại để chỉnh sửa.')
    if (b.active && !old?.active && rules(wid).filter((r) => r.active).length >= MAX_RULES)
      fail(400, 'Workspace đã đạt giới hạn 32 kế hoạch chủ đề.')
    if (typeof b.active !== 'boolean') fail(400, 'Chọn trạng thái kế hoạch.')
    if (b.active && JSON.parse(r.spec).timing === 'account_slots')
      fail(
        409,
        'Quy trình đang dùng khung giờ tài khoản. Chọn lịch theo độ trễ trước khi bật kế hoạch chủ đề.',
      )
    if (b.active && JSON.parse(r.spec).approval !== 'review')
      fail(400, 'Chọn quy trình ở chế độ chờ duyệt.')
    const times = values(b.times, MAX_TIMES, '00:00'.length, 'giờ đăng').sort()
    if (!times.length || times.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))
      fail(400, 'Giờ đăng cần có dạng HH:mm.')
    const keywords = values(b.keywords, MAX_KEYWORDS, 64, 'từ khóa')
    if (keywords.some((k) => !fold(k))) fail(400, 'Từ khóa cần chứa chữ hoặc số.')
    const reviewerId = str(b.reviewerId ?? old?.reviewerId ?? userId, 'người duyệt', 64, true)
    if (!db.prepare('SELECT 1 FROM members WHERE workspace_id=? AND user_id=?').get(wid, reviewerId))
      fail(400, 'Chọn người duyệt trong workspace này.')
    const spec = {
      reviewerId,
      active: b.active,
      topic: str(b.topic, 'chủ đề', LIMIT.nameLength, true),
      times,
      keywords,
      maxHours: integer(b.maxHours, POLICY.lookback, 1, POLICY.maxHours, 'tuổi bài khi đăng'),
    }
    db.prepare('INSERT OR REPLACE INTO plan_rules VALUES(?,?,?,?)').run(
      wid,
      r.id,
      JSON.stringify(spec),
      b.rev + 1,
    )
    db.prepare(
      "DELETE FROM plan_entries WHERE wid=? AND recipe=? AND item IN (SELECT id FROM auto_items WHERE status!='scheduled')",
    ).run(wid, r.id)
    fill(wid)
    return { ok: true }
  }
  const candidates =
    db.prepare(`SELECT i.id,i.recipeId,i.createdAt,i.updatedAt,(SELECT json_group_array(json_object('accountId',json_extract(value,'$.accountId'),'format',json_extract(value,'$.format'),'mode',json_extract(value,'$.mode'))) FROM json_each(i.targets)) targets,i.title,i.mediaUrl,i.subtitleUrl,i.detail,i.status,
 json_extract(i.src,'$.title') originalTitle,json_extract(i.src,'$.body') body,json_extract(i.src,'$.url') sourceUrl,
 json_extract(i.src,'$.publishedAt') publishedAt,e.at plannedAt FROM auto_items i JOIN auto_recipes r ON r.id=i.recipeId
 JOIN auto_sources s ON s.id=r.sourceId LEFT JOIN plan_entries e ON e.item=i.id
 WHERE i.wid=? AND i.recipeId=? AND i.status='review' AND i.recipeRev=r.rev AND i.sourceRev=s.rev
 ORDER BY (e.at IS NOT NULL) DESC,i.createdAt DESC,i.id LIMIT ?`)
  function fill(wid) {
    const now = clock(),
      active = rules(wid).filter((r) => r.active)
    if (!active.length) return []
    const busy = new Set(),
      stories = new Set(),
      pool = []
    const reserve = (ids, at, url) => {
      for (const id of ids) {
        busy.add(id + '|' + Math.floor(at / TIME.minute))
        if (url) stories.add(id + '|' + url)
      }
    }
    const scheduledJobs = db
      .prepare(
        `SELECT d.accountId,d.scheduledAt,p.source_url url FROM delivery_jobs d LEFT JOIN posts p ON p.workspace_id=d.workspaceId AND p.id=substr(d.idempotencyKey,1,instr(d.idempotencyKey,':')-1) WHERE d.workspaceId=? AND d.scheduledAt BETWEEN ? AND ? AND d.status<>'cancelled'`,
      )
      .all(wid, now - DAYS * TIME.day, now + DAYS * TIME.day)
    for (const j of scheduledJobs) reserve([j.accountId], j.scheduledAt, j.url)
    for (const r of active) {
      const options = slots(r.times, now)
      for (const j of candidates.all(wid, r.recipeId, POOL)) {
        const src = { title: j.originalTitle, body: j.body }
        if (!matches(r, src)) continue
        const expires = Date.parse(j.publishedAt) + r.maxHours * HOUR
        delete j.originalTitle
        delete j.body
        pool.push({
          ...j,
          targets: JSON.parse(j.targets),
          topic: r.topic,
          reviewerId: r.reviewerId,
          rev: r.rev,
          options,
          expires,
        })
      }
    }
    pool.sort(
      (a, b) =>
        Number(!!b.plannedAt) - Number(!!a.plannedAt) ||
        (a.plannedAt || 0) - (b.plannedAt || 0) ||
        b.createdAt - a.createdAt ||
        a.id.localeCompare(b.id),
    )
    // Reserve valid existing proposals before allocating or moving other items.
    const available = (j, at) =>
      at <= j.expires &&
      j.targets.every((t) => !busy.has(t.accountId + '|' + Math.floor(at / TIME.minute)))
    const duplicate = (j) =>
      j.sourceUrl && j.targets.some((t) => stories.has(t.accountId + '|' + j.sourceUrl))
    const take = (j, at) =>
      reserve(
        j.targets.map((t) => t.accountId),
        at,
        j.sourceUrl,
      )
    const kept = new Set()
    for (const j of pool)
      if (j.options.includes(j.plannedAt) && available(j, j.plannedAt) && !duplicate(j)) {
        kept.add(j.id)
        take(j, j.plannedAt)
      }
    return pool.map((j) => {
      const { options, expires, ...out } = j
      const dup = !kept.has(j.id) && duplicate(j)
      const at = kept.has(j.id)
        ? j.plannedAt
        : dup
          ? null
          : options.find((t) => available(j, t)) || null
      if (at && !kept.has(j.id)) take(j, at)
      if (at !== j.plannedAt)
        db.prepare('INSERT OR REPLACE INTO plan_entries VALUES(?,?,?,?,?)').run(
          wid,
          j.id,
          j.recipeId,
          j.topic,
          at,
        )
      return {
        ...out,
        plannedAt: at,
        reason: at ? 'ready' : dup ? 'duplicate' : expires <= now ? 'expired' : 'waiting',
      }
    })
  }
  const state = (wid) =>
    tx(db, () => {
      const drafts = fill(wid),
        plans = rules(wid)
      const history = db
        .prepare(
          "SELECT e.item id,e.recipe recipeId,e.topic,e.at plannedAt,i.title,i.status,i.postId FROM plan_entries e JOIN auto_items i ON i.id=e.item WHERE e.wid=? AND i.status='scheduled' ORDER BY e.at DESC LIMIT ?",
        )
        .all(wid, POLICY.recentRows)
      const scheduled = db
        .prepare(
          "SELECT e.recipe recipeId,d.scheduledAt plannedAt,p.title,i.status FROM delivery_jobs d JOIN posts p ON p.workspace_id=d.workspaceId AND p.id=substr(d.idempotencyKey,1,instr(d.idempotencyKey,':')-1) JOIN auto_items i ON i.wid=p.workspace_id AND i.postId=p.id JOIN plan_entries e ON e.item=i.id WHERE d.workspaceId=? AND d.scheduledAt BETWEEN ? AND ? AND d.status<>'cancelled' AND i.status='scheduled' GROUP BY i.id,d.scheduledAt",
        )
        .all(wid, clock(), clock() + DAYS * TIME.day)
      const dated = new Map(
        [...scheduled, ...drafts.filter((j) => j.plannedAt)].map((j) => [
          j.recipeId + '|' + j.plannedAt,
          j,
        ]),
      )
      const agenda = plans
        .filter((r) => r.active)
        .flatMap((r) =>
          slots(r.times, clock()).map((at) => {
            const j = dated.get(r.recipeId + '|' + at)
            return {
              at,
              day: dayKey(at),
              recipeId: r.recipeId,
              topic: r.topic,
              title: j?.title || '',
              status: j?.status || 'open',
            }
          }),
        )
        .sort((a, b) => a.at - b.at)
      return {
        rules: plans,
        agenda,
        drafts,
        history,
        recipes: db
          .prepare(
            "SELECT id,spec FROM auto_recipes WHERE wid=? AND json_extract(spec,'$.approval')='review' ORDER BY rowid DESC",
          )
          .all(wid)
          .map((r) => ({ id: r.id, name: JSON.parse(r.spec).name })),
      }
    })
  function approvals(wid, b, userId, approve) {
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > MAX_BATCH)
      fail(400, 'Chọn từ 1 đến 30 bài.')
    const drafts = new Map(fill(wid).map((j) => [j.id, j]))
    const seen = new Set()
    return b.items.map((input) => {
      const j = repo.item(wid, input?.id)
      if (rule(wid, j.recipeId)?.reviewerId !== userId)
        fail(403, 'Chỉ người duyệt được chọn cho chủ đề này mới có thể duyệt.')
      if (seen.has(j.id)) fail(400, 'Bài được chọn hai lần.')
      seen.add(j.id)
      if (j.status === 'scheduled' && entry(wid, j.id)?.at === input.at)
        return { id: j.id, postId: j.postId }
      const proposed = drafts.get(j.id)
      if (
        !proposed?.plannedAt ||
        proposed.plannedAt !== input.at ||
        proposed.rev !== input.rev ||
        proposed.updatedAt !== input.updatedAt
      )
        fail(409, 'Giờ hoặc bản nháp đã thay đổi. Xem lại kế hoạch trước khi duyệt.')
      return approve(j, { ...input, scheduledAt: new Date(proposed.plannedAt).toISOString() })
    })
  }
  let next = 0
  function tick() {
    if (clock() < next) return
    next = clock() + TIME.minute
    for (const { wid } of db
      .prepare("SELECT DISTINCT wid FROM plan_rules WHERE json_extract(spec,'$.active')=1")
      .all())
      tx(db, () => fill(wid))
  }
  function detail(wid, id) {
    const j = repo.item(wid, id)
    if (!rule(wid, j.recipeId)) fail(404, 'Không tìm thấy bản nháp trong kế hoạch.')
    const r = repo.recipe(wid, j.recipeId)
    return {
      id: j.id,
      recipeId: j.recipeId,
      title: j.title,
      status: j.status,
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
      targets: JSON.parse(j.targets),
      sourceUrl: JSON.parse(j.src).url,
      detail: j.detail,
      mediaUrl: j.mediaUrl,
      subtitleUrl: j.subtitleUrl,
      outdated: r.rev !== j.recipeRev || repo.source(wid, r.sourceId).rev !== j.sourceRev,
    }
  }
  return {
    state,
    detail,
    rule,
    save: (wid, b, userId) => tx(db, () => save(wid, b, userId)),
    matches,
    approvals,
    tick,
  }
}
