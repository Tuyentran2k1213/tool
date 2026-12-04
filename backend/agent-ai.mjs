import { randomUUID } from 'node:crypto'
import { fail } from './storage.mjs'

export const agentEngines = ['ollama', 'lmstudio', 'hermes', 'codex', 'assisted']
const registries = new WeakMap()
const AVAILABLE_MS = 30_000,
  COMPUTE_MS = 180_000,
  ASSISTED_MS = 300_000,
  MAX_RESULT = 100_000
function registry(db) {
  if (!registries.has(db)) registries.set(db, new Map())
  return registries.get(db)
}
export function agentStatus(db, id, now = Date.now()) {
  const machine = registry(db).get(id)
  if (!machine || (!machine.job && now - machine.seen > AVAILABLE_MS)) {
    registry(db).delete(id)
    return null
  }
  return { engine: machine.engine, model: machine.model, busy: Boolean(machine.job) }
}
export function readyAgent(db, wid, config, model) {
  const record = db
    .prepare(
      "SELECT 1 FROM agent_devices d JOIN members m ON m.workspace_id=d.workspace_id AND m.user_id=d.owner_id WHERE d.id=? AND d.workspace_id=? AND d.token_hash IS NOT NULL AND m.role IN ('owner','admin')",
    )
    .get(config.deviceId, wid)
  const status = record && agentStatus(db, config.deviceId)
  if (!status || status.engine !== config.engine || status.model !== model)
    fail(
      409,
      'Worker AI chưa trực tuyến với đúng chế độ và model trên máy đã chọn. Khởi động worker rồi thử lại bài.',
    )
  if (status.busy) fail(409, 'Worker AI đang bận. Thử lại khi máy rảnh.')
  return registry(db).get(config.deviceId)
}
export function forgetAgent(db, id) {
  registry(db).get(id)?.job?.cancel()
  registry(db).delete(id)
}
export function askAgent(machine, payload, parent) {
  const signal = AbortSignal.any([
    AbortSignal.timeout(machine.engine === 'assisted' ? ASSISTED_MS : COMPUTE_MS),
    ...(parent ? [parent] : []),
  ])
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const finish = (callback, result) => {
      signal.removeEventListener('abort', stop)
      machine.job = null
      callback(result)
    }
    const stop = () => finish(reject, new Error('Worker AI mất kết nối hoặc hết thời gian.'))
    machine.job = {
      id: randomUUID(),
      payload,
      claimed: false,
      finish: (answer) => finish(resolve, answer),
      cancel: stop,
    }
    signal.addEventListener('abort', stop, { once: true })
  })
}
export function agentAIRequest(db, device, path, body, now) {
  const machines = registry(db),
    machine = machines.get(device.id)
  const error = (status, message) => ({ status, data: { error: message } })
  if (path === 'poll') {
    if (
      !agentEngines.includes(body.engine) ||
      typeof body.model !== 'string' ||
      !/^[\w./:-]{1,128}$/.test(body.model)
    )
      return error(400, 'Chế độ hoặc model của worker không hợp lệ.')
    if (machine?.job && (machine.engine !== body.engine || machine.model !== body.model))
      return error(409, 'Máy đang xử lý với cấu hình khác.')
    const current = machine || {}
    Object.assign(current, { engine: body.engine, model: body.model, seen: now })
    machines.set(device.id, current)
    if (!device.last_seen || now - device.last_seen >= AVAILABLE_MS / 2)
      db.prepare('UPDATE agent_devices SET last_seen=? WHERE id=?').run(now, device.id)
    const job = current.job
    if (!job || job.claimed) return { status: 200, data: { job: null } }
    job.claimed = true
    return { status: 200, data: { job: { id: job.id, ...job.payload } } }
  }
  if (path !== 'result') return error(404, 'Không có thao tác này.')
  const job = machine?.job
  if (!job || !job.claimed || job.id !== body.id)
    return error(409, 'Tác vụ đã hết hạn hoặc thuộc máy khác.')
  if (body.failed === true) job.cancel()
  else {
    if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > MAX_RESULT)
      return error(400, 'Kết quả AI không hợp lệ.')
    job.finish(body.text)
  }
  machine.seen = now
  return { status: 200, data: { ok: true } }
}
