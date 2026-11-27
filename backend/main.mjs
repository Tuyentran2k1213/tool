import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { createApp } from './app.mjs'
const file = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(file)) process.loadEnvFile(file)
const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '4317' },
    host: { type: 'string', default: '127.0.0.1' },
    origin: { type: 'string' },
    paused: { type: 'boolean', default: false },
    data: { type: 'string', default: fileURLToPath(new URL('../data', import.meta.url)) },
  },
})
const port = Number(values.port),
  origin = values.origin || 'http://127.0.0.1:' + port
const { app } = createApp({
  secret: process.env.APP_SECRET,
  dir: values.data,
  origin,
  scheduler: !values.paused,
})
await app.listen({ port, host: values.host })
console.log('Kênh Studio · ' + origin)
for (const event of ['SIGTERM', 'SIGINT']) process.once(event, () => app.close())
