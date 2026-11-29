import { test as base, expect } from '@playwright/test'
import { createServer } from 'node:net'
import { mkdtemp, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createApp } from '../backend/app.mjs'

async function reservePort() {
  const probe = createServer()
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

export const test = base.extend({
  publisherRows: [null, { option: true }],
  studio: async ({ browserName, publisherRows }, use) => {
    expect(browserName).toBe('chromium')
    await access(new URL('../frontend/dist/index.html', import.meta.url))
    const port = await reservePort()
    const origin = 'http://127.0.0.1:' + port
    const dir = await mkdtemp(join(tmpdir(), 'kenh-regression-'))
    const secret = randomBytes(32).toString('hex')
    const outbound = []
    const options = {
      secret,
      dir,
      origin,
      scheduler: false,
      ...(publisherRows
        ? {
            automationDeps: {
              acquireSource: async ({ source }) => {
                expect(source.locator).toBe('https://example.org/game-feed.json')
                return publisherRows.map((row) => ({ ...row, publishedAt: new Date().toISOString() }))
              },
            },
          }
        : {}),
      fetchImpl: async (url) => {
        outbound.push(new URL(url).hostname)
        throw new Error('Fixture does not contact providers.')
      },
    }
    let app, automation
    const boot = async () => {
      const service = createApp(options)
      app = service.app
      automation = service.automation
      await app.listen({ port, host: '127.0.0.1' })
    }
    try {
      await boot()
      await use({
        origin,
        secret,
        tick: () => automation.tick(),
        restart: async () => {
          await app.close()
          await boot()
        },
      })
      expect(outbound).toEqual([])
    } finally {
      await app?.close()
      await rm(dir, { recursive: true, force: true })
    }
  },
})
export { expect } from '@playwright/test'
