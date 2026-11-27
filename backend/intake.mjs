import { Buffer } from 'node:buffer'
import { digest, fail, id, str, tx, webUrl } from './storage.mjs'

const MAX_DRAFTS = 100
const MAX_BYTES = 245_760
const TITLE_LENGTH = 240
const BODY_LENGTH = 30_000
const MAX_INTERVAL_DAYS = 365
const CLOCK_GRACE = 60_000
const DUE_PER_TICK = 20
const DAY = 86_400_000
const allowedColumns = ['title', 'body', 'sourceUrl']
const iso = (value) => (value == null ? null : new Date(value).toISOString())
const invalid = (message) => fail(400, message)

// Quoted fields retain embedded newlines, commas, and escaped double quotes.
function csvRecords(raw) {
  const rows = []
  let row = [],
    field = '',
    state = 'plain'
  function appendRow() {
    row.push(field)
    if (row.some((cell) => cell.trim() !== '')) rows.push(row)
    if (rows.length > MAX_DRAFTS + 1) invalid('Mỗi lần nhập tối đa 100 bản nháp.')
    row = []
    field = ''
  }
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (state === 'quoted') {
      if (c !== '"') field += c
      else if (raw[i + 1] === '"') {
        field += '"'
        i++
      } else state = 'closed'
      continue
    }
    if (c === ',') {
      row.push(field)
      field = ''
      state = 'plain'
    } else if (c === '\n') {
      appendRow()
      state = 'plain'
    } else if (state === 'closed') {
      invalid('CSV có ký tự ngoài dấu ngoặc kép ở dòng dữ liệu ' + (rows.length + 1) + '.')
    } else if (c === '"') {
      if (field !== '')
        invalid('CSV có dấu ngoặc kép sai vị trí ở dòng dữ liệu ' + (rows.length + 1) + '.')
      state = 'quoted'
    } else field += c
  }
  if (state === 'quoted') invalid('CSV chưa đóng dấu ngoặc kép.')
  appendRow()
  const columns = (rows.shift() ?? []).map((k) => k.trim())
  if (
    !columns.includes('title') ||
    !columns.includes('body') ||
    columns.some((key) => !allowedColumns.includes(key)) ||
    new Set(columns).size !== columns.length
  ) {
    invalid('Dòng đầu CSV cần title,body. Có thể thêm cột sourceUrl.')
  }
  return rows.map((cells, i) => {
    if (cells.length !== columns.length) invalid('Sai số cột ở bản ghi CSV ' + (i + 1) + '.')
    return Object.fromEntries(columns.map((column, index) => [column, cells[index]]))
  })
}

function parse(format, content) {
  if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > MAX_BYTES) {
    invalid('Chọn tệp hoặc văn bản UTF-8 tối đa 240 KiB.')
  }
  const raw = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  let records
  if (format === 'json') {
    try {
      records = JSON.parse(raw)
    } catch {
      invalid('JSON cần là danh sách các bản nháp hợp lệ.')
    }
  } else if (format === 'csv') records = csvRecords(raw)
  else if (format === 'text') {
    records = raw
      .trim()
      .split(/\n[ \t]*\n+/)
      .filter((block) => block.trim())
      .map((block) => {
        const [title, ...lines] = block.trim().split('\n')
        return { title, body: lines.join('\n') || title }
      })
  } else invalid('Định dạng nhập hỗ trợ là text, csv hoặc json.')
  if (!Array.isArray(records) || records.length === 0 || records.length > MAX_DRAFTS) {
    invalid('Mỗi nguồn cần từ 1 đến 100 bản nháp.')
  }
  return records.map((r, i) => {
    const label = ' ở bản ghi ' + (i + 1)
    if (
      !r ||
      Array.isArray(r) ||
      typeof r !== 'object' ||
      Object.keys(r).some((k) => !allowedColumns.includes(k))
    ) {
      invalid('Kiểm tra các cột title, body, sourceUrl' + label + '.')
    }
    const title = str(r.title, 'tiêu đề' + label, TITLE_LENGTH, true)
    const body = str(r.body, 'nội dung' + label, BODY_LENGTH)
    let sourceUrl
    try {
      sourceUrl = webUrl(r.sourceUrl)
    } catch {
      invalid('Liên kết nguồn không hợp lệ' + label + '.')
    }
    return { title, body, sourceUrl }
  })
}

function sourceOptions(body) {
  const name = str(body.name, 'tên nguồn', 100, true)
  const intervalDays = Number(body.intervalDays)
  const at = body.startsAt
  if (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > MAX_INTERVAL_DAYS)
    invalid('Chu kỳ cần từ 1 đến 365 ngày.')
  if (
    typeof at !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d\d:\d\d)$/.test(at) ||
    !Number.isFinite(Date.parse(at))
  ) {
    invalid('Cần thời điểm bắt đầu kèm múi giờ.')
  }
  return { name, intervalDays, start: Date.parse(at) }
}

export function createIntake(db, posts) {
  db.exec(`CREATE TABLE IF NOT EXISTS intake_batches(
    id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,created_by TEXT NOT NULL,
    request_key TEXT NOT NULL,digest TEXT NOT NULL,kind TEXT NOT NULL,name TEXT NOT NULL,
    status TEXT NOT NULL,records TEXT NOT NULL,total INTEGER NOT NULL,imported INTEGER NOT NULL,
    next_at INTEGER,interval_days INTEGER,result TEXT NOT NULL,created_at INTEGER NOT NULL,
    UNIQUE(workspace_id,request_key)
  );
  CREATE INDEX IF NOT EXISTS intake_due ON intake_batches(status,next_at);
  CREATE INDEX IF NOT EXISTS intake_workspace ON intake_batches(workspace_id,kind,created_at);`)
  const find = db.prepare(
    'SELECT digest,result FROM intake_batches WHERE workspace_id=? AND request_key=?',
  )
  const add =
    db.prepare(`INSERT INTO intake_batches(id,workspace_id,created_by,request_key,digest,kind,name,status,
    records,total,imported,next_at,interval_days,result,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  const sources =
    db.prepare(`SELECT id,name,total,imported,status,next_at,interval_days FROM intake_batches
    WHERE workspace_id=? AND kind='source' ORDER BY created_at DESC,id`)
  const saveDraft = (record, user) => posts.route('/api/posts', { ...record, targets: [] }, user).id

  function ingest(body, user) {
    const scheduled = body.action === 'source'
    const records = parse(body.format, body.content)
    const options = scheduled ? sourceOptions(body) : null
    const signature = digest(JSON.stringify([body.action, options, records]))
    const key =
      body.clientRequestId == null
        ? 'content:' + signature
        : 'request:' + str(body.clientRequestId, 'mã yêu cầu', 100, true)
    return tx(db, () => {
      const prior = find.get(user.workspaceId, key)
      if (prior) {
        if (prior.digest !== signature) fail(409, 'Mã yêu cầu đã dùng với nội dung khác.')
        return { ...JSON.parse(prior.result), replayed: true }
      }
      const now = Date.now()
      if (scheduled && options.start < now - CLOCK_GRACE)
        invalid('Thời điểm bắt đầu phải ở hiện tại hoặc tương lai.')
      const batchId = id()
      const result = scheduled
        ? { id: batchId, count: records.length }
        : { ids: records.map((r) => saveDraft(r, user)), count: records.length }
      add.run(
        batchId,
        user.workspaceId,
        user.id,
        key,
        signature,
        body.action,
        options?.name || '',
        scheduled ? 'active' : 'completed',
        scheduled ? JSON.stringify(records) : '[]',
        records.length,
        scheduled ? 0 : records.length,
        options?.start ?? null,
        options?.intervalDays ?? null,
        JSON.stringify(result),
        now,
      )
      return { ...result, replayed: false }
    })
  }
  function route(path, body, user) {
    if (path !== '/api/intake') return null
    if (!user?.workspaceId || !user.id) fail(401, 'Vui lòng đăng nhập để nhập nội dung.')
    if (body.action === 'list')
      return {
        sources: sources.all(user.workspaceId).map((r) => ({
          id: r.id,
          name: r.name,
          total: r.total,
          imported: r.imported,
          status: r.status,
          nextAt: iso(r.next_at),
          intervalDays: r.interval_days,
        })),
      }
    if (body.action === 'cancel') {
      const result = db
        .prepare(
          `UPDATE intake_batches SET status='cancelled',next_at=NULL,records='[]'
        WHERE id=? AND workspace_id=? AND kind='source' AND status='active'`,
        )
        .run(str(body.id, 'nguồn', 64, true), user.workspaceId)
      if (!result.changes) fail(409, 'Nguồn không hoạt động hoặc không thuộc nhóm.')
      return { ok: true }
    }
    if (body.action !== 'source' && body.action !== 'import') invalid('Chọn thao tác nhập nội dung.')
    return ingest(body, user)
  }
  const due = db.prepare(
    "SELECT * FROM intake_batches WHERE status='active' AND next_at<=? ORDER BY next_at,id LIMIT 1",
  )
  const advance = db.prepare(
    'UPDATE intake_batches SET imported=?,next_at=?,records=?,status=? WHERE id=?',
  )
  function tick(now = Date.now()) {
    let count = 0
    while (count < DUE_PER_TICK) {
      const processed = tx(db, () => {
        const row = due.get(now)
        if (!row) return false
        const records = JSON.parse(row.records)
        saveDraft(records[row.imported], { id: row.created_by, workspaceId: row.workspace_id })
        const imported = row.imported + 1,
          done = imported === row.total
        advance.run(
          imported,
          done ? null : row.next_at + row.interval_days * DAY,
          done ? '[]' : row.records,
          done ? 'completed' : 'active',
          row.id,
        )
        return true
      })
      if (!processed) break
      count++
    }
    return count
  }
  return { route, tick }
}
