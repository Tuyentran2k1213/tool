import {
  isImport,
  isPinned,
  platformOf,
  parsePostLink,
  linkPlatforms,
} from '../sources/conversation-links.mjs'
import { readSocialReplies } from '../sources/conversations.mjs'
import { facebookReader, videoDownload } from '../sources/facebook-video.mjs'
import { readThreadReplies } from '../sources/native.mjs'
import { createPlanner } from './planner.mjs'
import { captureThreadScreens } from '../sources/thread-screens.mjs'
import { dailyStyle, reelEndings, musicTracks } from '../../media-worker/reel-style.mjs'
import { createPageTopics } from './page-topics.mjs'
import { dailyPostTime, installDailyThreads, qualifyingThreads } from './daily-threads.mjs'
import { rankedThreadPosts, rankedThreadReplies, threadsFeed } from '../sources/ranked-threads.mjs'
import { createWatch } from './watch.mjs'
import { acceptsTopic, withOutputTags } from './topics.mjs'
import { acquireSource, downloadPublisherMedia } from '../sources/index.mjs'
import {
  downloadYouTube,
  mediaCapabilities,
  runCommentReel,
  runMediaJob,
  transcribeMedia,
} from '../media-pipeline.mjs'
import { createRepository } from './repository.mjs'
import { aiProviders, createAI, rewrite } from './ai.mjs'
import { renderMedia } from './render.mjs'
import { POLICY, choice, nextCheck, selectItems, dayKey } from './model.mjs'
import { LIMIT, TIME } from '../policy.mjs'
import { tx, id, fail, str } from '../storage.mjs'
import { requireAdmin } from '../auth.mjs'
import { createVideoImports } from './video-imports.mjs'
import { createBackgroundLibrary, withBackgroundCredit } from './backgrounds.mjs'

const MAX_DUE = 20,
  RETENTION_DAYS = 30,
  HOURS_PER_DAY = 24
const queueDetail = 'Đã xếp hàng kiểm tra nguồn.'
const changed = 'Cấu hình đã thay đổi. Kiểm tra luồng rồi thử lại.'
const safeDetail = (e) =>
  e.publicMessage ||
  (e.status && e.status < 500 ? e.message : 'Xử lý thất bại. Kiểm tra kết nối, tệp và cấu hình worker.')
const keyOf = (t) => t.accountId + ':' + t.format

export function createAutomation({
  dir,
  store,
  channels,
  posts,
  postQueue,
  media,
  fetchImpl,
  clock,
  automationDeps = {},
}) {
  const { db } = store,
    backgrounds = createBackgroundLibrary(db, dir),
    pageTopics = createPageTopics(db),
    repo = createRepository(store, channels, media, clock, postQueue, backgrounds),
    ai = createAI(store, { fetchImpl, clock })
  const planner = createPlanner({ db, repo, clock })
  const deps = {
    acquireSource,
    downloadPublisherMedia,
    downloadYouTube,
    mediaCapabilities,
    runCommentReel,
    readThreadReplies,
    captureThreadScreens,
    rankedThreadPosts,
    rankedThreadReplies,
    readSocialReplies,
    runMediaJob,
    transcribeMedia,
    ...automationDeps,
  }
  const previewUntil = new Map(),
    previewing = new Set()
  const PREVIEW_COUNT = 3,
    SOURCE_UNREADABLE = 422
  async function previewPage(wid, b) {
    const now = clock()
    for (const [k, until] of previewUntil) if (until <= now) previewUntil.delete(k)
    if (previewUntil.has(wid) || previewing.has(wid)) fail(429, 'Vui lòng chờ trước khi đọc thử lại.')
    previewUntil.set(wid, now + POLICY.manualCooldown)
    previewing.add(wid)
    try {
      const rows = await deps.acquireSource({
        source: { type: 'public_html', locator: b.locator, settings: b.settings },
        fetchImpl,
        signal: stop.signal,
      })
      return {
        items: rows
          .slice(0, PREVIEW_COUNT)
          .map(({ title, url, publishedAt }) => ({ title, url, publishedAt })),
      }
    } catch (e) {
      if (e.publicMessage) fail(e.status >= 500 ? SOURCE_UNREADABLE : e.status, e.publicMessage)
      if (e.name === 'TimeoutError' || e.name === 'AbortError')
        fail(408, 'Lượt đọc thử đã hết thời gian hoặc bị hủy.')
      throw e
    } finally {
      previewing.delete(wid)
    }
  }
  const stop = new AbortController()
  const videos = createVideoImports({ db, media, deps, clock, signal: stop.signal })
  const recipeStatus = (key, status, detail) =>
    db.prepare('UPDATE auto_recipes SET lastStatus=?,lastDetail=? WHERE id=?').run(status, detail, key)
  function enqueue(wid, key, manual = false, preview) {
    const r = repo.recipe(wid, key),
      now = clock(),
      existing = db
        .prepare("SELECT id FROM auto_polls WHERE recipeId=? AND status IN ('queued','processing')")
        .get(key)
    if (preview && existing) fail(409, 'Quy trình đang đọc nguồn. Chờ lượt này kết thúc rồi dựng thử.')
    if (manual && !preview && JSON.parse(r.spec).frequency === 'watch')
      fail(400, 'Quy trình này được kích hoạt khi nguồn có bài mới.')
    if (existing) return existing
    if (
      manual &&
      db
        .prepare('SELECT id FROM auto_polls WHERE recipeId=? AND createdAt>? LIMIT 1')
        .get(key, now - POLICY.manualCooldown)
    )
      fail(429, 'Nguồn vừa được kiểm tra. Vui lòng chờ 30 giây.')
    const pid = id()
    db.prepare("INSERT INTO auto_polls VALUES(?,?,?,'queued',?,?,NULL,0,NULL)").run(
      pid,
      wid,
      r.id,
      queueDetail,
      now,
    )
    if (preview)
      db.prepare('INSERT INTO auto_conversation_previews VALUES(?,?,?,?)').run(
        pid,
        preview.locator,
        r.rev,
        preview.sourceRev,
      )
    recipeStatus(key, 'queued', queueDetail)
    return { id: pid }
  }
  let sweptAt = -Infinity
  function maintenance() {
    const now = clock()
    tx(db, () => {
      db.prepare(
        "UPDATE auto_items SET status='failed',detail=?,claim=NULL,updatedAt=? WHERE status='processing' AND lease<=?",
      ).run('Worker đã ngắt giữa lần xử lý. Có thể thử lại.', now, now)
      db.prepare(
        "UPDATE auto_polls SET status='failed',detail=?,claim=NULL,finishedAt=? WHERE status='processing' AND lease<=?",
      ).run('Worker đã ngắt khi đọc nguồn.', now, now)
      for (const r of db
        .prepare(
          'SELECT * FROM auto_recipes WHERE enabled=1 AND nextAt>0 AND nextAt<=? ORDER BY nextAt LIMIT ?',
        )
        .all(now, MAX_DUE)) {
        enqueue(r.wid, r.id)
        db.prepare('UPDATE auto_recipes SET nextAt=? WHERE id=?').run(
          nextCheck(now, JSON.parse(r.spec)),
          r.id,
        )
      }
      for (const f of db
        .prepare(
          "SELECT f.* FROM auto_staged f WHERE NOT EXISTS(SELECT 1 FROM auto_items i WHERE i.id=f.itemId AND i.status='processing' AND i.claim=f.claim)",
        )
        .all()) {
        media.discard(f.wid, f.mid)
        db.prepare('DELETE FROM auto_staged WHERE mid=?').run(f.mid)
      }
      if (now - sweptAt < TIME.day) return
      sweptAt = now
      const cutoff = now - RETENTION_DAYS * TIME.day
      db.prepare('DELETE FROM auto_cache WHERE createdAt<?').run(cutoff)
      db.prepare('DELETE FROM auto_seen WHERE stamp<?').run(cutoff)
      db.prepare('DELETE FROM auto_polls WHERE finishedAt<?').run(cutoff)
      db.exec('DELETE FROM auto_conversation_previews WHERE pollId NOT IN (SELECT id FROM auto_polls)')
    })
  }
  function claim(table) {
    return db
      .prepare(
        'UPDATE ' +
          table +
          " SET status='processing',claim=?,lease=? WHERE id=(SELECT id FROM " +
          table +
          " WHERE status='queued' ORDER BY createdAt,rowid LIMIT 1) AND status='queued' RETURNING *",
      )
      .get(id(), clock() + POLICY.lease)
  }
  function owned(table, j) {
    return db
      .prepare('SELECT 1 FROM ' + table + " WHERE id=? AND claim=? AND status='processing'")
      .get(j.id, j.claim)
  }
  async function withLease(table, j, work) {
    const controller = new AbortController(),
      heartbeat = setInterval(() => {
        if (
          !db
            .prepare('UPDATE ' + table + ' SET lease=? WHERE id=? AND claim=?')
            .run(clock() + POLICY.lease, j.id, j.claim).changes
        )
          controller.abort()
      }, POLICY.heartbeat)
    try {
      return await work(
        AbortSignal.any([stop.signal, controller.signal, AbortSignal.timeout(POLICY.taskTime)]),
      )
    } finally {
      clearInterval(heartbeat)
    }
  }
  function verifiedBindings(r, spec) {
    const bindings = JSON.stringify(
      spec.targets.map((t) => channels.get(r.wid, t.accountId)?.bindingKey || ''),
    )
    if (
      db.prepare('SELECT bindings FROM auto_identities WHERE recipeId=?').get(r.id)?.bindings !==
      bindings
    )
      fail(409, 'Danh tính tài khoản đã đổi. Kiểm tra đích và lưu lại quy trình.')
    return bindings
  }
  function freshItems(r, s, picked) {
    const sourceKey = repo.sourceKey(s)
    const isSeen = db.prepare(
      'SELECT 1 FROM auto_seen WHERE recipeId=? AND sourceKey=? AND externalId=?',
    )
    const rule = planner.rule(r.wid, r.id)
    const { targets, media: options } = repo.describeRecipe(r)
    return picked.filter(
      (row) =>
        (!rule?.active || planner.matches(rule, row)) &&
        !isSeen.get(r.id, sourceKey, row.externalId) &&
        (!options.minComments || targets.every((t) => !pageTopics.known(r.wid, t.accountId, row))) &&
        targets.some((target) => acceptsTopic(target, row)),
    )
  }
  function queueItems(r, s, bindings, picked, limit, hold = false) {
    const fresh = freshItems(r, s, picked),
      sourceKey = repo.sourceKey(s)
    const mark = db.prepare('INSERT OR IGNORE INTO auto_seen VALUES(?,?,?,?)')
    let count = 0
    for (const row of fresh) {
      if (count >= limit) break
      if (['facebook_page', 'facebook_link'].includes(s.type) && row.facebookVideoId) {
        const videoKey = 'facebook-video:' + row.facebookVideoId
        if (!mark.run(r.id, sourceKey, videoKey, clock()).changes) continue
      }
      mark.run(r.id, sourceKey, row.externalId, clock())
      const itemId = id()
      const result = db
        .prepare(
          "INSERT OR IGNORE INTO auto_items VALUES(?,?,?,?,?,?,'queued','',?,'[]',?,'','','',?,?,?,?,0,NULL)",
        )
        .run(
          itemId,
          r.wid,
          r.id,
          sourceKey,
          row.externalId,
          JSON.stringify(hold ? { ...row, previewLocal: true } : row),
          row.title,
          bindings,
          clock(),
          clock(),
          r.rev,
          s.rev,
        )
      if (result.changes && row.rankedReplies && repo.describeRecipe(r).media.minComments) {
        for (const target of repo.describeRecipe(r).targets)
          pageTopics.remember(r.wid, target.accountId, row)
      }
      if (hold && result.changes) db.prepare('INSERT INTO auto_review_holds VALUES(?)').run(itemId)
      count += Number(result.changes)
    }
    return count
  }
  const watch = createWatch({
    db,
    repo,
    clock,
    signal: stop.signal,
    acquire: (source, secrets, signal) => deps.acquireSource({ source, secrets, signal, fetchImpl }),
    onNew: (wid, s, rows) => {
      const recipes = db
        .prepare(
          "SELECT * FROM auto_recipes WHERE wid=? AND sourceId=? AND enabled=1 AND json_extract(spec,'$.frequency')='watch'",
        )
        .all(wid, s.id)
      for (const r of recipes) {
        const spec = repo.describeRecipe(r)
        let bindings
        try {
          bindings = verifiedBindings(r, spec)
        } catch (e) {
          recipeStatus(r.id, 'failed', safeDetail(e))
          continue
        }
        const count = queueItems(r, s, bindings, rows, rows.length)
        if (count) recipeStatus(r.id, 'queued', 'Đã nhận ' + count + ' bài mới từ danh sách theo dõi.')
      }
    },
  })
  async function poll(j, signal) {
    const r = repo.recipe(j.wid, j.recipeId),
      spec = repo.describeRecipe(r),
      s = repo.source(j.wid, r.sourceId),
      source = repo.describe(s)
    try {
      const bindings = verifiedBindings(r, spec)
      const preview = db.prepare('SELECT * FROM auto_conversation_previews WHERE pollId=?').get(j.id)
      if (preview && (preview.recipeRev !== r.rev || preview.sourceRev !== s.rev)) fail(409, changed)
      if (preview?.locator) {
        source.type = platformOf(source.type) + '_link'
        source.locator = preview.locator
      }
      source.settings = {
        ...source.settings,
        order: !preview?.locator && spec.rank === 'hot' ? 'hot' : 'latest',
        windowDays: Math.min(
          source.settings.windowDays ?? Infinity,
          Math.ceil(spec.lookbackHours / HOURS_PER_DAY),
        ),
      }
      if (
        spec.media.minComments &&
        db
          .prepare('SELECT 1 FROM auto_items WHERE recipeId=? AND createdAt>=? LIMIT 1')
          .get(r.id, Date.parse(dayKey(clock()) + 'T00:00:00+07:00'))
      ) {
        const detail = 'Quy trình đã nhận một bài hôm nay. Mở Kết quả chạy để xem hoặc duyệt.'
        db.prepare(
          "UPDATE auto_polls SET status='empty',detail=?,finishedAt=?,claim=NULL WHERE id=?",
        ).run(detail, clock(), j.id)
        recipeStatus(r.id, 'empty', detail)
        return
      }
      const secrets = repo.secrets(s)
      const remoteRanking =
        source.rankedThreads &&
        source.type !== threadsFeed &&
        !preview?.locator &&
        (spec.media.commentOrder === 'reactions' ||
          (source.type === 'threads_account' && spec.rank === 'hot'))
      if (spec.media.minComments && !source.rankedThreads)
        fail(400, 'Nguồn đã mất cấu hình đọc lượt tim. Mở nguồn để kết nối lại.')
      const rows = remoteRanking
        ? await deps.rankedThreadPosts(source, secrets.infominerKey, fetchImpl, signal, clock())
        : await deps.acquireSource({ source, secrets, fetchImpl, signal })
      const ranked = isPinned(source.type) ? rows : selectItems(rows, spec, new Set(), clock())
      const picked = spec.media.minComments
        ? await qualifyingThreads(freshItems(r, s, ranked), spec, source, (url) =>
            deps.rankedThreadReplies(url, secrets.infominerKey, fetchImpl, signal),
          )
        : ranked
      signal.throwIfAborted()
      tx(db, () => {
        if (!owned('auto_polls', j)) return
        if (r.rev !== repo.recipe(j.wid, r.id).rev || s.rev !== repo.source(j.wid, s.id).rev)
          fail(409, changed)

        const count = queueItems(
          r,
          s,
          bindings,
          picked,
          preview ? 1 : spec.itemsPerRun,
          Boolean(preview),
        )
        const detail =
            'Đọc ' +
            rows.length +
            ' mục, chọn ' +
            count +
            ' bài mới.' +
            (!count && spec.media.minComments
              ? ' Chưa tìm được chủ đề mới cho Page có ít nhất 10 bình luận khác nhau có lượt tim. Studio sẽ kiểm tra ở lượt sau.'
              : '') +
            (!count && picked.length
              ? ' Kiểm tra bộ lọc chủ đề, hashtag và bài đã nhận của quy trình.'
              : ''),
          status = count ? 'completed' : 'empty'
        db.prepare('UPDATE auto_polls SET status=?,detail=?,finishedAt=?,claim=NULL WHERE id=?').run(
          status,
          detail,
          clock(),
          j.id,
        )
        recipeStatus(r.id, status, detail)
      })
    } catch (e) {
      if (owned('auto_polls', j)) {
        const detail = safeDetail(e)
        db.prepare(
          "UPDATE auto_polls SET status='failed',detail=?,finishedAt=?,claim=NULL WHERE id=?",
        ).run(detail, clock(), j.id)
        db.prepare(
          "UPDATE auto_recipes SET lastStatus='failed',lastDetail=?,nextAt=max(nextAt,?) WHERE id=? AND rev=?",
        ).run(detail, clock() + POLICY.errorBackoff, r.id, r.rev)
      }
    }
  }
  function context(j) {
    const r = repo.recipe(j.wid, j.recipeId),
      s = repo.source(j.wid, r.sourceId)
    if (r.rev !== j.recipeRev || s.rev !== j.sourceRev || repo.sourceKey(s) !== j.sourceKey)
      fail(409, changed)
    const spec = repo.describeRecipe(r),
      bindings = JSON.parse(j.bindings)
    const item = JSON.parse(j.src)
    const targets = [],
      accounts = []
    spec.targets.forEach((t, i) => {
      if (!acceptsTopic(t, item)) return
      const a = channels.get(j.wid, t.accountId)
      if (!a || bindings[i] !== a.bindingKey) fail(409, 'Danh tính tài khoản đích đã thay đổi.')
      targets.push(t)
      accounts.push(a)
    })
    if (!targets.length) fail(409, 'Bài nguồn không khớp bộ lọc của đích nào.')
    return { spec: { ...spec, targets }, source: repo.describe(s), accounts }
  }
  function schedule(j, spec, edits = {}) {
    const existing = JSON.parse(j.targets),
      changes = new Map()
    if (edits.targets !== undefined) {
      if (!Array.isArray(edits.targets) || edits.targets.length !== existing.length)
        fail(400, 'Cần nội dung cho từng đích.')
      for (const edit of edits.targets)
        changes.set(keyOf(edit), str(edit.body, 'bản duyệt', LIMIT.bodyLength, true))
    }
    const policies = new Map(spec.targets.map((t) => [keyOf(t), t]))
    const targets = existing.map((t) => {
      const policy = policies.get(keyOf(t))
      if (!policy) fail(409, changed)
      const body = edits.targets ? changes.get(keyOf(t)) || fail(400, 'Đích duyệt không khớp.') : t.body
      return {
        ...t,
        body: str(
          withBackgroundCredit(withOutputTags(body, policy), t.backgroundCredit),
          'nội dung',
          LIMIT.bodyLength,
          true,
        ),
      }
    })
    const title = str(edits.title ?? j.title, 'tiêu đề', LIMIT.titleLength, true)
    const byAccount = spec.timing === 'account_slots'
    if (byAccount && edits.scheduledAt) fail(400, 'Luồng này dùng khung giờ riêng của từng tài khoản.')
    const groups = byAccount ? targets.map((t) => [t]) : [targets]
    const sourceUrl = JSON.parse(j.src).url
    let firstPost
    for (const [index, destinations] of groups.entries()) {
      const scheduledAt = byAccount
        ? postQueue.nextAvailable(j.wid, destinations[0].accountId)
        : edits.scheduledAt ||
          new Date(
            spec.media.minComments ? dailyPostTime(clock()) : clock() + spec.delayMinutes * TIME.minute,
          ).toISOString()
      const post = posts.route(
        '/api/posts',
        {
          clientRequestId: 'automation:' + j.id + (byAccount ? ':' + index : ''),
          title,
          body: destinations[0].body,
          sourceUrl,
          scheduledAt,
          targets: destinations,
        },
        { workspaceId: j.wid },
      )
      firstPost ??= post.id
      if (byAccount) Object.assign(destinations[0], { postId: post.id, scheduledAt })
    }
    db.prepare(
      "UPDATE auto_items SET status='scheduled',title=?,targets=?,postId=?,detail=?,updatedAt=?,claim=NULL WHERE id=?",
    ).run(title, JSON.stringify(targets), firstPost, 'Đã chuyển sang lịch đăng.', clock(), j.id)
    return { id: j.id, postId: firstPost }
  }
  async function prepare(j, signal) {
    const created = []
    try {
      const { spec, source, accounts } = context(j),
        item = JSON.parse(j.src),
        ctx = {
          wid: j.wid,
          recipe: item.previewLocal ? { ...spec, aiProvider: 'none' } : spec,
          runId: j.id,
          brand: accounts.length === 1 ? accounts[0].name : '',
          pickBackground: () => backgrounds.pick(j.wid, j.recipeId, j.id, spec.media),
          signal,
          replies: (id) => {
            const secrets = repo.secrets(repo.source(j.wid, source.id))
            if (
              source.rankedThreads &&
              source.type !== threadsFeed &&
              spec.media.commentOrder === 'reactions'
            )
              return deps.rankedThreadReplies(item.url, secrets.infominerKey, fetchImpl, signal)
            return platformOf(source.type) === 'threads'
              ? deps.readThreadReplies(id, secrets.accessToken, fetchImpl, signal)
              : deps.readSocialReplies(source, id, secrets, fetchImpl, signal, spec.media.commentOrder)
          },
          facebookVideo: (id) => {
            const saved = repo.source(j.wid, source.id)
            const read = facebookReader(source.settings, repo.secrets(saved), (url, options) =>
              fetchImpl(url, { ...options, signal: AbortSignal.any([signal, options.signal]) }),
            )
            return videoDownload(read, id)
          },
          stage: (mid) =>
            db.prepare('INSERT INTO auto_staged VALUES(?,?,?,?)').run(mid, j.wid, j.id, j.claim),
        }
      const editorialTargets = spec.targets.map((t, i) => ({
        platform: accounts[i].platform,
        format: t.format,
        instruction: t.instruction,
      }))
      const asset = await renderMedia({ ai, ctx, item, source, media, deps, created })
      signal.throwIfAborted()
      context(j)
      const draft = await rewrite(
        ai,
        ctx,
        { ...item, transcript: asset.transcript || item.transcript },
        editorialTargets,
      )
      const targets = spec.targets.map((t, i) => {
        const video = ['video', 'reel', 'shorts'].includes(t.format),
          photo = t.format === 'photo'
        if ((video && !asset.mime.startsWith('video/')) || (photo && !asset.mime.startsWith('image/')))
          fail(400, 'Đích ảnh/video cần bật xử lý tệp và chọn nguồn đúng định dạng.')
        const mediaUrl =
          t.format === 'link'
            ? item.url
            : video || photo || t.format === 'story' || t.format === 'pin'
              ? asset.mediaUrl
              : ''
        return {
          accountId: t.accountId,
          format: t.format,
          mode: t.mode,
          body: str(
            withBackgroundCredit(
              withOutputTags(channels.renderStyle(j.wid, accounts[i], draft.bodies[i], draft.title), t),
              asset.backgroundCredit,
            ),
            'nội dung',
            LIMIT.bodyLength,
            true,
          ),
          mediaUrl,
          ...(asset.rankedCommentCount ? { rankedCommentCount: asset.rankedCommentCount } : {}),
          ...(asset.reelStyle ? { reelStyle: asset.reelStyle } : {}),
          ...(asset.backgroundLabel
            ? { backgroundLabel: asset.backgroundLabel, backgroundCredit: asset.backgroundCredit }
            : {}),
        }
      })
      tx(db, () => {
        signal.throwIfAborted()
        if (!owned('auto_items', j)) fail(409, changed)
        context(j)
        db.prepare(
          "UPDATE auto_items SET status='review',detail='',title=?,targets=?,mediaUrl=?,subtitleUrl=?,updatedAt=?,claim=NULL WHERE id=?",
        ).run(draft.title, JSON.stringify(targets), asset.mediaUrl, asset.subtitleUrl, clock(), j.id)
        db.prepare('DELETE FROM auto_staged WHERE itemId=? AND claim=?').run(j.id, j.claim)
        const hold = db.prepare('SELECT 1 FROM auto_review_holds WHERE itemId=?').get(j.id)
        if (spec.approval === 'auto' && spec.enabled && !hold) {
          try {
            tx(db, () => schedule(repo.item(j.wid, j.id), spec))
          } catch (error) {
            if (error.code !== 'NO_ACCOUNT_SLOT') throw error
            db.prepare('UPDATE auto_items SET detail=? WHERE id=?').run(
              error.message + ' Sau đó duyệt lại bài này.',
              j.id,
            )
          }
        }
      })
    } catch (e) {
      for (const mid of created) media.discard(j.wid, mid)
      db.prepare(
        "UPDATE auto_items SET status='failed',detail=?,updatedAt=?,claim=NULL WHERE id=? AND claim=?",
      ).run(safeDetail(e), clock(), j.id, j.claim)
    }
  }
  const lanes = new Map()
  function work(table, perform) {
    if (lanes.has(table)) return lanes.get(table)
    if (stop.signal.aborted) return
    const j = claim(table)
    if (!j) return
    const task = withLease(table, j, (signal) => perform(j, signal)).finally(() => lanes.delete(table))
    lanes.set(table, task)
    return task
  }
  async function tick() {
    if (stop.signal.aborted) return
    maintenance()
    planner.tick()
    await Promise.all([
      watch.tick(),
      (async () => {
        await work('auto_polls', poll)
        await work('auto_items', prepare)
      })(),
    ])
  }
  function withVoiceSelection(settings, save) {
    if (settings?.enabled === false || settings?.voiceMode === 'silent') return save()
    const picked = ['rotate', 'random'].includes(settings?.voiceMode || 'rotate')
      ? settings?.commentVoices
      : undefined
    if (!settings?.narratorVoice && picked === undefined) return save()
    return Promise.resolve(deps.mediaCapabilities()).then(({ voices = [] }) => {
      if (picked !== undefined && !Array.isArray(picked)) fail(400, 'Danh sách giọng không hợp lệ.')
      if ([settings.narratorVoice, ...(picked || [])].filter(Boolean).some((v) => !voices.includes(v)))
        fail(400, 'Một giọng đã chọn hiện không có trên worker. Hãy kiểm tra lại danh sách giọng.')
      return save()
    })
  }
  function command(action, b, user) {
    const wid = user.workspaceId
    if (!['review', 'plan-approve'].includes(action)) requireAdmin(user)
    if (action === 'video-import') return videos.start(wid, b)
    if (action === 'plan-rule') return planner.save(wid, b, user.id)
    if (action === 'plan-approve')
      return tx(db, () =>
        planner.approvals(wid, b, user.id, (j, edits) => schedule(j, context(j).spec, edits)),
      )
    if (action === 'sources')
      return tx(db, () => {
        const saved = repo.saveSource(wid, b)
        watch.resetSource(wid, saved.id)
        return saved
      })
    if (action === 'preview-conversation')
      return tx(db, () => {
        const r = repo.recipe(wid, b.id),
          spec = repo.describeRecipe(r),
          s = repo.source(wid, r.sourceId)
        if (
          !spec.media.enabled ||
          (spec.media.template !== 'thread_comments' && platformOf(s.type) !== 'facebook')
        )
          fail(400, 'Chọn quy trình dựng video hội thoại hoặc video Facebook.')
        if (b.locator && (spec.media.minComments || s.type === threadsFeed))
          fail(400, 'Mẫu này tự chọn bài từ nguồn đã lưu. Để trống liên kết dựng thử.')
        const pid = platformOf(s.type)
        if (b.locator && (isImport(s.type) || !Object.hasOwn(linkPlatforms, pid)))
          fail(400, 'Nguồn này chỉ hỗ trợ dựng thử bài đã thiết lập.')
        const locator = b.locator
          ? parsePostLink(str(b.locator, 'liên kết', LIMIT.urlLength, true), pid).url
          : ''
        return enqueue(wid, r.id, true, { locator, sourceRev: s.rev })
      })
    if (action === 'preview-html') return previewPage(wid, b)
    if (action === 'watch') return watch.save(wid, b)
    if (action === 'ai') return ai.save(wid, b, user.id)
    if (action === 'daily-threads')
      return withVoiceSelection(b.style, () =>
        tx(db, () => {
          if (b.runMode !== undefined && !['once', 'daily'].includes(b.runMode))
            fail(400, 'Chế độ chạy không hợp lệ.')
          if (b.useAgent === true && !ai.list(wid).some((p) => p.provider === 'agent'))
            fail(400, 'Cấu hình AI trên máy agent đã ghép trước khi bật biên tập.')
          const installed = installDailyThreads(wid, b, repo, channels, db)
          pageTopics.seed(wid, b.accountId)
          if (b.runMode === 'once' && !installed.existing) enqueue(wid, installed.id, true)
          return installed
        }),
      )
    if (action === 'recipes') {
      if (b.id && planner.rule(wid, b.id)?.active && b.timing === 'account_slots')
        fail(409, 'Tạm dừng kế hoạch chủ đề trước khi chọn khung giờ tài khoản.')
      if (b.id && planner.rule(wid, b.id)?.active && b.approval === 'auto')
        fail(409, 'Tạm dừng chủ đề trong Kế hoạch trước khi bật tự đăng.')
      return withVoiceSelection(b.media, () => repo.saveRecipe(wid, b))
    }
    if (action === 'run') return tx(db, () => enqueue(wid, b.id, true))
    return tx(db, () => {
      const j = repo.item(wid, b.id)
      if (action === 'reel-outro') {
        const spec = context(j).spec
        if (
          j.status !== 'review' ||
          spec.media.template !== 'thread_comments' ||
          j.mediaUrl !== b.expectedMediaUrl
        )
          fail(409, 'Bản dựng đã đổi. Mở lại kết quả hiện tại.')
        const src = JSON.parse(j.src),
          outro = str(b.outro, 'lời kết', LIMIT.titleLength)
        if (
          outro ===
          (JSON.parse(j.targets || '[]')[0]?.reelStyle?.outro ??
            src.reelOutro ??
            spec.media.outro ??
            '')
        )
          return { id: j.id }
        db.prepare('INSERT OR IGNORE INTO auto_review_holds VALUES(?)').run(j.id)
        db.prepare("UPDATE auto_items SET src=?,status='queued',detail=?,updatedAt=? WHERE id=?").run(
          JSON.stringify({ ...src, reelOutro: outro }),
          'Đang chờ dựng lại lời kết.',
          clock(),
          j.id,
        )
        return { id: j.id }
      }
      if (action === 'retry') {
        const r = repo.recipe(wid, j.recipeId),
          s = repo.source(wid, r.sourceId)
        const staleReview = j.status === 'review' && (j.recipeRev !== r.rev || j.sourceRev !== s.rev)
        if (j.status !== 'failed' && !staleReview)
          fail(409, 'Chỉ xử lý lại bài lỗi hoặc bài chờ duyệt có cấu hình cũ.')
        if (repo.sourceKey(s) !== j.sourceKey) fail(409, 'Nguồn đã đổi. Hãy kiểm tra nguồn mới.')
        if (staleReview) db.prepare('INSERT OR IGNORE INTO auto_review_holds VALUES(?)').run(j.id)
        const spec = repo.describeRecipe(r),
          bindings = verifiedBindings(r, spec)
        db.prepare(
          "UPDATE auto_items SET status='queued',detail='',updatedAt=?,bindings=?,recipeRev=?,sourceRev=? WHERE id=?",
        ).run(clock(), bindings, r.rev, s.rev, j.id)
        return { id: j.id }
      }
      if (action !== 'review') fail(404, 'Không tìm thấy thao tác.')
      choice(b.decision, ['approve', 'reject'], 'duyệt')
      if (j.status === 'scheduled' && b.decision === 'approve') return { id: j.id, postId: j.postId }
      if (j.status !== 'review') fail(409, 'Bài không ở trạng thái chờ duyệt.')
      if (b.expectedMediaUrl !== undefined && b.expectedMediaUrl !== j.mediaUrl)
        fail(409, 'Video đã dựng lại. Hãy xem bản mới trước khi duyệt.')
      const planRule = planner.rule(wid, j.recipeId)
      if (planRule?.active && planRule.reviewerId !== user.id)
        fail(403, 'Chủ đề đã chỉ định người duyệt khác.')
      if (b.decision === 'reject') {
        db.prepare("UPDATE auto_items SET status='rejected',updatedAt=? WHERE id=?").run(clock(), j.id)
        return { id: j.id }
      }
      if (planRule?.active) fail(409, 'Mở Kế hoạch để duyệt bản nháp theo khung giờ của chủ đề.')
      return schedule(j, context(j).spec, b)
    })
  }
  const state = async (wid) => ({
    ...repo.state(wid),
    aiProviders,
    aiConfigs: ai.list(wid),
    capabilities: await deps.mediaCapabilities(),
    backgrounds: backgrounds.list,
    reelStudio: { defaults: dailyStyle, endings: reelEndings, tracks: musicTracks },
  })
  return {
    state,
    videos,
    backgrounds,
    planner,
    watch,
    command,
    tick,
    close: async () => {
      stop.abort()
      await Promise.all([...lanes.values(), watch.close(), videos.close()])
    },
  }
}
