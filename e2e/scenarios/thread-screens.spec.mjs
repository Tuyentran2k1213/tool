import { test, expect } from '@playwright/test'
import { captureThreadScreens } from '../../backend/sources/thread-screens.mjs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('captures the matching public reply from its parent thread and discards a sign-in overlay', async ({
  browser,
}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-visible-threads-'))
  const root = 'https://www.threads.com/@source/post/root'
  const rows = [
    { url: root, text: 'Câu hỏi gốc' },
    { url: 'https://www.threads.com/@linh/post/abc', author: 'linh', text: 'Mình chọn biển.' },
    { url: 'https://www.threads.com/@an/post/xyz', author: 'an', text: 'Trả lời bị che' },
  ]
  const launch = async () => {
    const ctx = await browser.newContext()
    return {
      close: () => ctx.close(),
      newContext: async () => ({
        route: (...args) => ctx.route(...args),
        routeWebSocket: (...args) => ctx.routeWebSocket(...args),
        newPage: async () => {
          const p = await ctx.newPage()
          await p.route('**/*', (route) => {
            const content = route.request().url().endsWith('/root')
              ? '<article><time>1</time><p>Câu hỏi gốc</p></article><article><a href="/@linh">linh</a><time>2</time><p>Mình chọn biển.</p></article>'
              : '<p>Trả lời bị che</p><dialog open aria-modal="true">Đăng nhập</dialog>'
            return route.fulfill({
              contentType: 'text/html; charset=utf-8',
              body: '<!doctype html><meta charset=utf-8><main>' + content + '</main>',
            })
          })
          return p
        },
      }),
    }
  }
  try {
    const files = await captureThreadScreens({
      root,
      rows,
      dir,
      source: { type: 'threads_search' },
      mode: 'prefer',
      launch,
    })
    expect(files.map(Boolean)).toEqual([true, true, false])
    for (const file of files.slice(0, 2)) {
      expect((await readFile(file)).readUInt32BE(0)).toBe(0x89504e47)
      expect(JSON.parse(await readFile(file + '.focus.json', 'utf8'))).toHaveLength(4)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
