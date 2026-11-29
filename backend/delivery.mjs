import { randomUUID } from 'node:crypto'
import { equal as constantEqual, tx } from './storage.mjs'
import { getPlatform } from './catalog.mjs'
import { publish } from './providers/publish.mjs'
import { createOperations } from './operations.mjs'
import { DELIVERY_STATE as S, TIME, publicUrl, receipt } from './providers/transport.mjs'
import { MAX_UPLOAD_DISPATCHES, UPLOAD_CHECKPOINT_PREFIX } from './youtube-session.mjs'

const LEASE_LIFETIME = 180_000
const HEARTBEAT_INTERVAL = TIME.minute
const PAUSE_RECHECK_INTERVAL = TIME.minute
const MAX_JOBS_PER_TICK = 12
const MAX_ACTIVE_JOBS = 4
const MAX_RATE_RETRIES = 5
const MAX_TEXT_LENGTH = 100_000
const LIMIT = Object.freeze({
  timestamp: 8.64e15,
  key: 300,
  title: 1000,
  url: 8192,
  target: 300,
  telegramText: 4096,
})
const PUBLIC_COLUMNS =
  'id,workspaceId,accountId,platform,format,mode,title,body,mediaUrl,replyTo,scheduledAt,nextAt,status,detail,idempotencyKey,remoteId,createdAt,updatedAt,committed'
function invalid(message, status = 400) {
  throw Object.assign(new Error(message), { status, statusCode: status })
}
function checkedText(value, label, max = MAX_TEXT_LENGTH) {
  if (typeof value !== 'string' || value.length > max) invalid('Kiểm tra ' + label + '.')
  return value
}
function safeDate(value) {
  const time = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isSafeInteger(time) || time < 0 || time > LIMIT.timestamp)
    invalid('Thời gian đăng không hợp lệ.')
  return time
}
function positiveChanges(result) {
  if (!result.changes) invalid('Bài đã đổi trạng thái hoặc không còn thuộc thao tác này.', 409)
}

export function createDelivery({ db, getAccount, assets, fetchImpl = fetch, clock = Date.now }) {
  db.exec(
    [
      'CREATE TABLE IF NOT EXISTS delivery_jobs (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL, accountId TEXT NOT NULL,',
      'platform TEXT NOT NULL, format TEXT NOT NULL, mode TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,',
      'mediaUrl TEXT NOT NULL, replyTo TEXT NOT NULL, scheduledAt INTEGER NOT NULL, nextAt INTEGER NOT NULL,',
      "status TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', idempotencyKey TEXT NOT NULL, remoteId TEXT NOT NULL DEFAULT '',",
      'createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,',
      "checkpoint TEXT NOT NULL DEFAULT '', polls INTEGER NOT NULL DEFAULT 0, leaseUntil INTEGER DEFAULT 0, claim TEXT, bindingKey TEXT, committed INTEGER NOT NULL DEFAULT 0,",
      'UNIQUE(workspaceId,idempotencyKey));',
      'CREATE INDEX IF NOT EXISTS delivery_due ON delivery_jobs(status,nextAt);',
      'CREATE INDEX IF NOT EXISTS delivery_workspace ON delivery_jobs(workspaceId,scheduledAt);',
      'CREATE INDEX IF NOT EXISTS delivery_claimed ON delivery_jobs(workspaceId,accountId,status);',
      'CREATE TABLE IF NOT EXISTS delivery_cooldowns(workspaceId TEXT, accountId TEXT, until INTEGER NOT NULL, PRIMARY KEY(workspaceId,accountId));',
    ].join(' '),
  )
  tx(db, () => {
    const columns = new Set(
      db
        .prepare('PRAGMA table_info(delivery_jobs)')
        .all()
        .map((row) => row.name),
    )
    if (!columns.has('handoffUrl')) db.exec('ALTER TABLE delivery_jobs ADD COLUMN handoffUrl TEXT')
    if (!columns.has('bindingKey')) db.exec('ALTER TABLE delivery_jobs ADD COLUMN bindingKey TEXT')
    if (!columns.has('committed'))
      db.exec('ALTER TABLE delivery_jobs ADD COLUMN committed INTEGER NOT NULL DEFAULT 0')
    if (!columns.has('runs'))
      db.exec('ALTER TABLE delivery_jobs ADD COLUMN runs INTEGER NOT NULL DEFAULT 0')
  })
  const operations = createOperations(db, clock)
  const byId = db.prepare(
    'SELECT ' + PUBLIC_COLUMNS + ' FROM delivery_jobs WHERE workspaceId=? AND id=?',
  )
  const byKey = db.prepare(
    'SELECT ' + PUBLIC_COLUMNS + ' FROM delivery_jobs WHERE workspaceId=? AND idempotencyKey=?',
  )
  const insert = db.prepare(
    'INSERT INTO delivery_jobs(id,workspaceId,accountId,platform,format,mode,title,body,mediaUrl,replyTo,scheduledAt,nextAt,status,idempotencyKey,createdAt,updatedAt,bindingKey,handoffUrl) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(workspaceId,idempotencyKey) DO NOTHING',
  )
  function enqueue(item) {
    const { workspaceId, accountId, format, scheduledAt } = item
    const mode = item.mode || 'manual'
    const key = checkedText(item.idempotencyKey || randomUUID(), 'idempotencyKey', LIMIT.key)
    const account = getAccount(workspaceId, accountId)
    if (!account) invalid('Kênh không tồn tại trong nhóm.', 404)
    const platform = getPlatform(account.platform)
    const custom = !platform && /^custom_[\w-]+$/.test(account.platform)
    if (!['manual', 'api'].includes(mode) || (!platform?.formats.includes(format) && !custom))
      invalid('Định dạng hoặc cách gửi không hợp lệ.')
    if (mode === 'api' && !platform?.automatic.includes(format))
      invalid('Định dạng này cần đăng thủ công.')
    const time = safeDate(scheduledAt)
    const title = checkedText(item.title ?? '', 'tiêu đề', LIMIT.title)
    const body = checkedText(item.body ?? '', 'nội dung')
    const mediaUrl = checkedText(item.mediaUrl ?? '', 'tệp đính kèm', LIMIT.url)
    const replyTo = checkedText(item.replyTo ?? '', 'ID mục tiêu', LIMIT.target)
    if (!body.trim() && !mediaUrl && !title.trim()) invalid('Bài viết cần nội dung hoặc tệp.')
    if (mode === 'api') {
      if (!account.bindingKey) invalid('Cấu hình danh tính tài khoản trước khi hẹn lịch API.')
      if (account.platform === 'youtube' && ['video', 'shorts'].includes(format)) {
        if (!/^local:[a-f0-9]{32}$/.test(mediaUrl))
          invalid('Chọn video đã tải lên máy chủ để gửi sang YouTube.')
      } else if (['link', 'photo', 'video', 'reel'].includes(format)) {
        try {
          if (!mediaUrl.startsWith('local:') || !assets?.check(workspaceId, format, mediaUrl))
            publicUrl(mediaUrl)
        } catch {
          invalid('Cần liên kết HTTPS công khai cho định dạng này.')
        }
      } else if (!body.trim()) invalid('Bài gửi API cần nội dung.')
      if (['comment', 'reply'].includes(format) && !replyTo.trim())
        invalid('Nhập ID bài hoặc bình luận cần trả lời.')
    }
    const now = clock()
    insert.run(
      randomUUID(),
      workspaceId,
      accountId,
      account.platform,
      format,
      mode,
      title,
      body,
      mediaUrl,
      replyTo,
      time,
      time,
      S.scheduled,
      key,
      now,
      now,
      account.bindingKey || null,
      mode === 'manual' ? account.url || null : null,
    )
    const saved = byKey.get(workspaceId, key)
    if (
      saved.accountId !== accountId ||
      saved.format !== format ||
      saved.body !== body ||
      saved.title !== title ||
      saved.mediaUrl !== mediaUrl ||
      saved.replyTo !== replyTo ||
      saved.mode !== mode ||
      saved.scheduledAt !== time
    ) {
      invalid('Mã chống trùng đã được dùng cho một nội dung khác.', 409)
    }
    return saved
  }
  function list(workspaceId) {
    return db
      .prepare(
        'SELECT ' +
          PUBLIC_COLUMNS +
          ' FROM delivery_jobs WHERE workspaceId=? ORDER BY scheduledAt,createdAt,id',
      )
      .all(workspaceId)
  }
  function cancel(workspaceId, id) {
    positiveChanges(
      db
        .prepare(
          'UPDATE delivery_jobs SET status=?,updatedAt=? WHERE workspaceId=? AND id=? AND committed=0 AND status IN (?,?,?)',
        )
        .run(S.cancelled, clock(), workspaceId, id, S.scheduled, S.manual, S.failed),
    )
    return byId.get(workspaceId, id)
  }
  function removeForEdit(workspaceId, id) {
    positiveChanges(
      db
        .prepare(
          'DELETE FROM delivery_jobs WHERE workspaceId=? AND id=? AND committed=0 AND status IN (?,?,?,?)',
        )
        .run(workspaceId, id, S.scheduled, S.manual, S.failed, S.cancelled),
    )
  }
  function complete(workspaceId, id, remoteId = '') {
    const external = checkedText(remoteId || '', 'ID bài đã đăng', 500)
    positiveChanges(
      db
        .prepare(
          "UPDATE delivery_jobs SET status=?,remoteId=?,detail=?,checkpoint='',updatedAt=? WHERE workspaceId=? AND id=? AND status=?",
        )
        .run(
          S.published,
          external,
          'Người dùng đã xác nhận bài đăng.',
          clock(),
          workspaceId,
          id,
          S.manual,
        ),
    )
    return byId.get(workspaceId, id)
  }
  function retry(workspaceId, id) {
    // Ambiguous sends require reconciliation. Retrying them silently could publish twice.
    positiveChanges(
      db
        .prepare(
          'UPDATE delivery_jobs SET status=?,detail=?,attempts=0,checkpoint=?,polls=0,nextAt=?,updatedAt=? WHERE workspaceId=? AND id=? AND committed=0 AND status=?',
        )
        .run(S.scheduled, '', '', clock(), clock(), workspaceId, id, S.failed),
    )
    return byId.get(workspaceId, id)
  }
  const due = db.prepare(
    'UPDATE delivery_jobs SET status=?,claim=?,leaseUntil=?,updatedAt=?,runs=runs+1 WHERE id=(' +
      'SELECT q.id FROM delivery_jobs q WHERE q.status=? AND q.nextAt<=? AND NOT EXISTS (' +
      'SELECT 1 FROM delivery_jobs a WHERE a.status=? AND a.workspaceId=q.workspaceId AND a.accountId=q.accountId)' +
      " AND (q.mode='manual' OR NOT EXISTS (SELECT 1 FROM delivery_cooldowns c WHERE c.workspaceId=q.workspaceId AND c.accountId=q.accountId AND c.until>?))" +
      ' ORDER BY q.nextAt,q.createdAt LIMIT 1) AND status=? RETURNING *',
  )
  const finalize = db.prepare(
    'UPDATE delivery_jobs SET status=?,detail=?,remoteId=?,nextAt=?,checkpoint=?,polls=?,attempts=?,updatedAt=?,committed=?,claim=NULL,leaseUntil=0 WHERE id=? AND claim=? AND status=?',
  )
  function finish(
    job,
    state,
    detail = '',
    {
      remoteId = '',
      delay = 0,
      checkpoint = job.checkpoint,
      polls = job.polls,
      attempts = job.attempts,
      committed = job.committed,
    } = {},
  ) {
    const now = clock()
    // Once the platform has accepted a publish, only reconciliation may resolve ambiguity.
    if (state === S.failed && committed) state = S.review
    finalize.run(
      state,
      detail,
      remoteId,
      now + delay,
      state === S.published ? '' : checkpoint,
      polls,
      attempts,
      now,
      committed,
      job.id,
      job.claim,
      S.sending,
    )
  }
  async function process(job) {
    const keepAlive = setInterval(() => {
      db.prepare('UPDATE delivery_jobs SET leaseUntil=? WHERE id=? AND claim=? AND status=?').run(
        clock() + LEASE_LIFETIME,
        job.id,
        job.claim,
        S.sending,
      )
    }, HEARTBEAT_INTERVAL)
    keepAlive.unref?.()
    try {
      let account = getAccount(job.workspaceId, job.accountId)
      if (!account || account.platform !== job.platform)
        return finish(job, S.failed, 'Kênh đã bị xóa hoặc thay đổi.')
      if ((account.settings?.paused ?? account.config?.paused) === 'yes') {
        return finish(job, S.scheduled, 'Kênh đang tạm dừng. Giữ lịch để tiếp tục sau.', {
          delay: PAUSE_RECHECK_INTERVAL,
        })
      }
      if (job.mode === 'manual')
        return finish(job, S.manual, 'Đến lịch. Hãy mở kênh và hoàn tất bài đăng.')
      const matches = (value) => job.bindingKey && value?.bindingKey === job.bindingKey
      const changed = () =>
        finish(
          job,
          S.failed,
          'Danh tính kênh đã đổi hoặc lịch cũ thiếu xác nhận tài khoản. Kiểm tra đích và lưu lại lịch.',
        )
      if (!matches(account)) return changed()
      if (account.refreshAuth) {
        try {
          account = await account.refreshAuth()
        } catch {
          return finish(job, S.failed, 'Không làm mới được quyền truy cập. Hãy kết nối lại kênh.')
        }
        if (!matches(account)) return changed()
      }
      const payload =
        job.platform !== 'youtube' && job.mediaUrl.startsWith('local:') && assets
          ? { ...job, mediaUrl: assets.link(job) }
          : job
      const result = await publish(account, payload, fetchImpl)
      if (result?.checkpoint)
        return finish(
          job,
          S.scheduled,
          result.committed
            ? 'Nền tảng đang xử lý yêu cầu đăng. Chờ xác nhận.'
            : 'Đang chuẩn bị nội dung trên nền tảng.',
          {
            checkpoint: result.checkpoint,
            committed: result.committed || job.committed ? 1 : 0,
            polls: job.polls + 1,
            delay: result.wait,
          },
        )
      return finish(job, S.published, 'API đã trả về ID xác nhận.', {
        remoteId: receipt(result?.id).id,
      })
    } catch (error) {
      const message = error.publicMessage || 'Chưa xác định kết quả gửi. Kiểm tra bài trên nền tảng.'
      if (error.deliveryState === S.scheduled) {
        const delay = Math.max(error.delay || TIME.minute, TIME.minute * 2 ** job.attempts)
        db.prepare(
          'INSERT INTO delivery_cooldowns VALUES(?,?,?) ON CONFLICT(workspaceId,accountId) DO UPDATE SET until=max(until,excluded.until)',
        ).run(job.workspaceId, job.accountId, clock() + delay)
        if (job.attempts >= MAX_RATE_RETRIES)
          return finish(job, S.failed, 'Hết số lần chờ giới hạn tần suất. Kiểm tra hạn mức của kênh.')
        return finish(job, S.scheduled, message, { delay, attempts: job.attempts + 1 })
      }
      return finish(job, error.deliveryState === S.failed ? S.failed : S.review, message)
    } finally {
      clearInterval(keepAlive)
    }
  }
  let active = 0
  async function tick() {
    if (active >= MAX_ACTIVE_JOBS) return 0
    let count = 0
    const now = clock()
    // This checkpoint is bound to the workspace/account/job and encrypted. A new
    // dispatch must probe the existing upload before sending further bytes.
    db.prepare(
      'UPDATE delivery_jobs SET status=?,claim=NULL,leaseUntil=0,polls=polls+1,nextAt=?,updatedAt=? ' +
        "WHERE status=? AND leaseUntil<? AND platform='youtube' AND format IN ('video','shorts') " +
        'AND committed=1 AND bindingKey IS NOT NULL AND checkpoint LIKE ? AND polls<?',
    ).run(S.scheduled, now, now, S.sending, now, UPLOAD_CHECKPOINT_PREFIX + '%', MAX_UPLOAD_DISPATCHES)
    db.prepare(
      'UPDATE delivery_jobs SET status=?,detail=?,claim=NULL,leaseUntil=0,updatedAt=? WHERE status=? AND leaseUntil<?',
    ).run(
      S.review,
      'Tiến trình dừng giữa lần gửi. Kiểm tra kênh trước khi xác nhận.',
      now,
      S.sending,
      now,
    )
    async function lane() {
      while (count < MAX_JOBS_PER_TICK && active < MAX_ACTIVE_JOBS) {
        const time = clock()
        const job = due.get(
          S.sending,
          randomUUID(),
          time + LEASE_LIFETIME,
          time,
          S.scheduled,
          time,
          S.sending,
          time,
          S.scheduled,
        )
        if (!job) return
        count++
        active++
        try {
          await process(job)
        } finally {
          active--
        }
      }
    }
    await Promise.all(Array.from({ length: MAX_ACTIVE_JOBS - active }, lane))
    return count
  }
  function acceptTelegramUpdate(workspaceId, accountId, secretHeader, payload) {
    const account = getAccount(workspaceId, accountId)
    const secret = account?.secrets?.webhookSecret
    if (
      account?.platform !== 'telegram' ||
      typeof secret !== 'string' ||
      secret.length < 16 ||
      typeof secretHeader !== 'string' ||
      !constantEqual(secretHeader, secret)
    )
      invalid('Webhook không hợp lệ.', 403)
    const settings = { ...account.config, ...account.settings }
    const msg = payload?.message
    const keyword = settings.replyKeyword
    if (
      !msg ||
      msg.from?.is_bot ||
      !Number.isSafeInteger(payload.update_id) ||
      !Number.isSafeInteger(msg.message_id) ||
      typeof keyword !== 'string' ||
      !/^\/[a-z0-9_]{1,32}$/i.test(keyword) ||
      !settings.replyText ||
      String(msg.text || '')
        .trim()
        .toLowerCase() !== keyword.toLowerCase()
    )
      return { accepted: false }
    const target = String(settings.chatId || '').toLowerCase()
    if (
      !target ||
      (String(msg.chat?.id) !== target &&
        (!msg.chat?.username || '@' + String(msg.chat.username).toLowerCase() !== target))
    )
      return { accepted: false }
    const key = 'telegram:' + accountId + ':' + payload.update_id
    if (byKey.get(workspaceId, key)) return { accepted: true }
    enqueue({
      workspaceId,
      accountId,
      format: 'reply',
      mode: 'api',
      replyTo: String(msg.message_id),
      body: checkedText(settings.replyText, 'nội dung tự trả lời', LIMIT.telegramText),
      scheduledAt: clock(),
      idempotencyKey: key,
    })
    return { accepted: true }
  }
  return {
    enqueue,
    list,
    cancel,
    complete,
    retry,
    removeForEdit,
    tick,
    acceptTelegramUpdate,
    operations,
  }
}
