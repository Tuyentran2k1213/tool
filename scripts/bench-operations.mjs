import { DatabaseSync } from 'node:sqlite'
import { performance } from 'node:perf_hooks'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createDelivery } from '../backend/delivery.mjs'
import { tx } from '../backend/storage.mjs'

const jobs = 20_000,
  samples = 200,
  channels = 40
const dir = mkdtempSync(join(tmpdir(), 'kenh-bench-')),
  db = new DatabaseSync(join(dir, 'bench.sqlite'))
try {
  db.exec('PRAGMA journal_mode=WAL')
  const delivery = createDelivery({
    db,
    getAccount: () => ({ platform: 'x', bindingKey: 'fixture', secrets: {} }),
    clock: () => 0,
  })
  const seed =
    db.prepare(`INSERT INTO delivery_jobs (id,workspaceId,accountId,platform,format,mode,title,body,mediaUrl,replyTo,scheduledAt,nextAt,status,idempotencyKey,createdAt,updatedAt)
    VALUES(?,?,?,'x','text','manual',?,'','','',0,0,?,?,?,?)`)
  tx(db, () => {
    const statuses = ['published', 'scheduled', 'failed', 'needs_review']
    for (let n = 0; n < jobs; n++)
      seed.run(
        String(n),
        n % 7 === 0 ? 'secondary' : 'primary',
        'acct' + (n % channels),
        'Lịch ' + n,
        statuses[Math.floor(n / channels) % statuses.length],
        String(n),
        n,
        n,
      )
  })
  db.exec('ANALYZE')
  const elapsed = []
  for (let n = 0; n < samples; n++) {
    const start = performance.now()
    const page = delivery.operations.list('primary', {
      status: 'needs_review',
      accountId: 'acct' + (n % channels),
    })
    if (page.items.length !== 30 || !page.nextCursor) throw Error('Incomplete benchmark fixture')
    elapsed.push(performance.now() - start)
  }
  elapsed.sort((a, b) => a - b)
  const percentile = (p) => Number(elapsed[Math.ceil(p * samples) - 1].toFixed(3))
  console.log(
    JSON.stringify({
      jobs,
      samples,
      rowsPerPage: 30,
      storage: 'temporary SQLite WAL',
      node: process.version,
      platform: process.platform,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
    }),
  )
} finally {
  db.close()
  rmSync(dir, { recursive: true, force: true })
}
