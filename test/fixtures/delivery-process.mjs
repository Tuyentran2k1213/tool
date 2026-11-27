import { DatabaseSync } from 'node:sqlite'
import { createDelivery } from '../../backend/delivery.mjs'

// Parent supplies a disposable database and a loopback-only HTTP sink.
const [filename, destination] = process.argv.slice(2)
const sink = new URL(destination)
if (sink.origin !== 'http://127.0.0.1:' + sink.port) throw Error('Loopback sink required')
const db = new DatabaseSync(filename)
db.exec('PRAGMA journal_mode=WAL')
const worker = createDelivery({
  db,
  getAccount: () => ({
    platform: 'x',
    bindingKey: 'test-binding',
    secrets: { accessToken: 'test-only' },
  }),
  fetchImpl: (_url, options) => fetch(sink, options),
})
const job = worker.enqueue({
  workspaceId: 'qa',
  accountId: 'first',
  body: 'First',
  mode: 'api',
  format: 'text',
  scheduledAt: Date.now(),
})
process.send({ jobId: job.id })
await worker.tick()
db.close()
