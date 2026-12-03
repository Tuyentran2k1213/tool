import { test as base, expect } from '@playwright/test'
import { createServer } from 'node:net'
import { mkdtemp, rm, access, mkdir, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createApp } from '../backend/app.mjs'
import { runProgram } from '../media-worker/runtime.mjs'
import { acquireSource } from '../backend/sources/index.mjs'

async function reservePort() {
  const probe = createServer()
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}

export const test = base.extend({
  publisherRows: [null, { option: true }],
  presetPack: [false, { option: true }],
  dailyFeed: [null, { option: true }],
  studio: async ({ browserName, publisherRows, presetPack, dailyFeed }, use) => {
    expect(browserName).toBe('chromium')
    await access(new URL('../frontend/dist/index.html', import.meta.url))
    const port = await reservePort()
    const origin = 'http://127.0.0.1:' + port
    const dir = await mkdtemp(join(tmpdir(), 'kenh-regression-'))
    const secret = randomBytes(32).toString('hex')
    if (presetPack) {
      const pack = join(dir, 'reel-backgrounds')
      await mkdir(pack)
      const video = await readFile(
        new URL('../frontend/public/guide/threads-background.mp4', import.meta.url),
      )
      const presets = ['park-a', 'park-b'].map((id) => ({
        id,
        group: 'parkour',
        label: id,
        author: 'Studio QA',
        source: 'https://example.org/source',
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        size: video.length,
        duration: 3,
      }))
      await Promise.all(presets.map((p) => writeFile(join(pack, p.id + '.mp4'), video)))
      await runProgram('ffmpeg', [
        '-v',
        'error',
        '-i',
        join(pack, 'park-a.mp4'),
        '-frames:v',
        '1',
        '-vf',
        'scale=90:160',
        '-threads',
        '1',
        join(pack, 'park-a.jpg'),
      ])
      await writeFile(join(pack, 'park-b.jpg'), await readFile(join(pack, 'park-a.jpg')))
      await writeFile(join(pack, 'catalog.json'), JSON.stringify(presets))
    }
    const outbound = []
    let offset = 0
    const clock = () => Date.now() + offset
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
      ...(dailyFeed
        ? {
            clock,
            automationDeps: {
              acquireSource: (options) =>
                acquireSource({
                  ...options,
                  readFeed: async () => ({
                    text: JSON.stringify(
                      dailyFeed.items.map((row) => ({
                        ...row,
                        publishedAt: new Date(clock() - 1000).toISOString(),
                      })),
                    ),
                  }),
                }),
              mediaCapabilities: async () => ({
                ffmpeg: true,
                tts: true,
                asr: false,
                voices: ['Hải Đăng', 'Trúc Ly', 'Thiện Minh'],
                voiceSamples: ['Hải Đăng', 'Trúc Ly', 'Thiện Minh'],
              }),
              captureThreadScreens: async ({ rows }) => rows.map(() => null),
              runCommentReel: async (job) => {
                if (job.voiceMode === 'random') {
                  expect(job.narratorVoice).toBe('Thiện Minh')
                  expect(job.commentVoices).toEqual(['Trúc Ly', 'Hải Đăng'])
                } else expect(job.voiceMode).toBe('rotate')
                expect(job.blocks.slice(1)).toEqual(
                  dailyFeed.items[1].replies
                    .slice(0, 12)
                    .reverse()
                    .map((r) => r.text),
                )
                await writeFile(job.outputPath, await readFile(job.sourcePath))
                return { srt: '1\n00:00:00,000 --> 00:00:01,000\nDemo\n' }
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
        advanceTo: (at) => {
          offset = at - Date.now()
        },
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
