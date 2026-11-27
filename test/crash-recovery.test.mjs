import test from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { createDelivery } from '../backend/delivery.mjs'

test(
  'hard process loss after remote receipt leaves one post and releases other accounts',
  { timeout: 20_000 },
  async (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'kenh-crash-')),
      file = join(folder, 'queue.sqlite')
    const received = []
    let acknowledge
    const accepted = new Promise((resolve) => {
      acknowledge = resolve
    })
    const sink = createServer(async (req, res) => {
      const parts = []
      for await (const bytes of req) parts.push(bytes)
      const { text } = JSON.parse(Buffer.concat(parts).toString('utf8'))
      received.push(text)
      if (text === 'First') {
        acknowledge()
        return
      } // Platform accepted the post and connection remains in-flight.
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: { id: 'second-receipt' } }))
    })
    await new Promise((resolve) => sink.listen(0, '127.0.0.1', resolve))
    const address = 'http://127.0.0.1:' + sink.address().port
    const child = fork(new URL('./fixtures/delivery-process.mjs', import.meta.url), [file, address], {
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    })
    const exited = once(child, 'exit')
    let db
    t.after(async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      await exited
      db?.close()
      sink.closeAllConnections()
      await new Promise((resolve) => sink.close(resolve))
      rmSync(folder, { recursive: true, force: true })
    })
    const first = await Promise.race([
      once(child, 'message').then(([m]) => m),
      exited.then(() => {
        throw Error('Worker stopped before setup')
      }),
    ])
    await Promise.race([
      accepted,
      exited.then(() => {
        throw Error('Worker stopped before provider receipt')
      }),
    ])
    child.kill('SIGKILL')
    await exited
    db = new DatabaseSync(file)
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    const lease = db.prepare('SELECT leaseUntil,status FROM delivery_jobs WHERE id=?').get(first.jobId)
    assert.equal(lease.status, 'sending')
    const recovered = createDelivery({
      db,
      clock: () => lease.leaseUntil + 1,
      getAccount: () => ({
        platform: 'x',
        bindingKey: 'test-binding',
        secrets: { accessToken: 'test-only' },
      }),
      fetchImpl: (_url, opts) => fetch(address, opts),
    })
    recovered.enqueue({
      workspaceId: 'qa',
      accountId: 'second',
      format: 'text',
      mode: 'api',
      body: 'Second',
      scheduledAt: lease.leaseUntil,
    })
    await recovered.tick()
    const rows = recovered.operations.list('qa').items
    const uncertain = rows.find((r) => r.id === first.jobId)
    assert.equal(uncertain.status, 'needs_review')
    assert.equal(rows.find((r) => r.accountId === 'second').remoteId, 'second-receipt')
    assert.throws(() => recovered.retry('qa', first.jobId))
    recovered.operations.reconcile(
      { workspaceId: 'qa', id: 'operator', name: 'Người vận hành', role: 'admin' },
      {
        id: first.jobId,
        decision: 'published',
        expectedRevision: uncertain.revision,
        remoteId: 'first-receipt',
        note: 'Tra được biên nhận trên kênh.',
      },
    )
    await recovered.tick()
    assert.deepEqual(received, ['First', 'Second'])
  },
)
