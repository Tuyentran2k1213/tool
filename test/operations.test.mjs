import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createDelivery } from '../backend/delivery.mjs'

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  let now = 1000,
    requests = 0
  const deps = {
    db,
    clock: () => now,
    getAccount: () => ({
      id: 'a',
      platform: 'x',
      bindingKey: 'b',
      settings: {},
      secrets: { accessToken: 'invisible-token' },
    }),
    fetchImpl: async () => {
      requests++
      return new Response(null, { status: 503 })
    },
  }
  const delivery = createDelivery(deps)
  function add(wid = 'w', accountId = 'a', overrides = {}) {
    return delivery.enqueue({
      workspaceId: wid,
      accountId,
      mode: 'api',
      format: 'text',
      title: 'test',
      body: 'test',
      scheduledAt: now,
      ...overrides,
    })
  }
  const user = { workspaceId: 'w', id: 'u', role: 'owner', name: 'Lan' }
  return {
    db,
    delivery,
    ops: delivery.operations,
    deps,
    add,
    user,
    requests: () => requests,
    setTime: (n) => (now = n),
  }
}
test('filtered keyset pages cover same-timestamp jobs once across workspaces', (t) => {
  const h = fixture(t)
  for (let i = 0; i < 72; i++) h.add('w', 'a')
  h.add('w', 'b')
  h.add('other', 'a')
  const found = [],
    query = { accountId: 'a', status: 'scheduled' }
  let cursor = null
  do {
    const page = h.ops.list('w', { ...query, cursor })
    for (const row of page.items) {
      found.push(row.id)
      assert.equal(row.accountId, 'a')
      assert.equal(row.committed, false)
      assert.ok(row.revision)
      assert.ok(!('bindingKey' in row || 'checkpoint' in row || 'body' in row))
    }
    cursor = page.nextCursor
    if (cursor) {
      assert.throws(() => h.ops.list('other', { ...query, cursor }), { status: 400 })
      assert.throws(() => h.ops.list('w', { status: 'failed', accountId: 'a', cursor }), {
        status: 400,
      })
    }
  } while (cursor)
  assert.equal(found.length, 72)
  assert.equal(new Set(found).size, 72)
  assert.throws(() => h.ops.list('w', { cursor: 'invalid' }), { status: 400 })
  assert.throws(() => h.ops.history('other', found[0]), { status: 404 })
})
test('uncertain send records evidence and requires authorized reconciliation before separate retry', async (t) => {
  const h = fixture(t),
    job = h.add()
  await h.delivery.tick()
  const current = () => h.ops.list('w').items[0]
  assert.equal(current().status, 'needs_review')
  assert.equal(current().attempts, 1)
  const decision = {
    id: job.id,
    decision: 'not_published',
    note: 'Đã tra lịch sử của kênh.',
    expectedRevision: current().revision,
  }
  const editor = { ...h.user, role: 'editor' }
  assert.throws(() => h.ops.reconcile(editor, decision), { status: 403 })
  assert.throws(() => h.ops.reconcile(h.user, { ...decision, note: '?' }), { status: 400 })
  assert.throws(() => h.ops.reconcile({ ...h.user, workspaceId: 'other' }, decision), { status: 404 })
  assert.deepEqual(h.ops.reconcile(h.user, decision), { id: job.id, status: 'failed' })
  assert.throws(() => h.ops.reconcile(h.user, decision), { status: 409 })
  await h.delivery.tick()
  assert.equal(h.requests(), 1)
  h.ops.action(h.user, job.id, 'retried', () => h.delivery.retry('w', job.id))
  await h.delivery.tick()
  assert.equal(current().status, 'needs_review')
  assert.equal(current().attempts, 2)
  assert.throws(() => h.ops.reconcile(h.user, { ...decision, decision: 'published' }), { status: 409 })
  const p = {
    ...decision,
    decision: 'published',
    expectedRevision: current().revision,
    remoteId: 'actual-id',
  }
  h.ops.reconcile(editor, p)
  const events = h.ops.history('w', job.id).events
  assert.equal(current().remoteId, 'actual-id')
  assert.equal(events[0].actorName, 'Lan')
  assert.equal(events[0].kind, 'reconciled_published')
  assert.ok(events.some((e) => e.kind === 'reconciled_absent' && e.detail === decision.note))
  assert.ok(events.some((e) => e.kind === 'retried'))
  assert.ok(!JSON.stringify(events).includes('invisible-token'))
})
test('legacy state is baselined once and event retention stays bounded', (t) => {
  const h = fixture(t),
    job = h.add()
  h.db.exec(
    'DROP TRIGGER ops_changed; DROP TRIGGER ops_created; DROP TRIGGER ops_removed; DROP TABLE operation_events',
  )
  const upgraded = createDelivery(h.deps)
  assert.deepEqual(
    upgraded.operations.history('w', job.id).events.map((e) => e.kind),
    ['baseline'],
  )
  createDelivery(h.deps)
  assert.equal(h.ops.history('w', job.id).events.length, 1)
  const update = h.db.prepare('UPDATE delivery_jobs SET status=? WHERE id=?')
  for (let i = 0; i < 160; i++) update.run(i % 2 ? 'sending' : 'scheduled', job.id)
  const realCount = h.db.prepare('SELECT count(*) n FROM operation_events WHERE jobId=?').get(job.id).n
  assert.equal(realCount, 120)
  const view = h.ops.history('w', job.id)
  assert.equal(view.events.length, 60)
  assert.ok(view.truncated)
})
test('transaction rollback reverts receipt, note, journal and actor together', async (t) => {
  const h = fixture(t),
    job = h.add()
  await h.delivery.tick()
  const before = h.ops.list('w').items[0]
  h.db.exec(
    "CREATE TRIGGER reject_evidence BEFORE UPDATE OF actorName ON operation_events BEGIN SELECT RAISE(ABORT,'disk simulation'); END",
  )
  assert.throws(() =>
    h.ops.reconcile(h.user, {
      id: job.id,
      expectedRevision: before.revision,
      decision: 'published',
      note: 'Đã kiểm tra trên kênh.',
    }),
  )
  const after = h.ops.list('w').items[0]
  assert.equal(after.status, 'needs_review')
  assert.equal(after.revision, before.revision)
})
