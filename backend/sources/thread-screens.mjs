import { firefox } from 'playwright-core'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { parsePostLink } from './conversation-links.mjs'
import { sourceError } from './network.mjs'
const captureBudget = 60000,
  navigationBudget = 8000,
  matchBudget = 3000,
  maxImageBytes = 4194304
const sites = ['threads.com', 'threads.net', 'cdninstagram.com', 'fbcdn.net', 'cdn.fbsbx.com']
function allowed(url) {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      sites.some((host) => u.hostname === host || u.hostname.endsWith('.' + host))
    )
  } catch {
    return false
  }
}
function matchesPost(url, id) {
  try {
    return parsePostLink(url, 'threads').id === id
  } catch {
    return false
  }
}
function unobscured(el) {
  const doc = el.ownerDocument
  if (
    [...doc.querySelectorAll('dialog[open], [aria-modal="true"],[role="dialog"]')].some(
      (d) => d.getClientRects().length && !d.contains(el),
    )
  )
    return false
  const rects = [...el.getClientRects()].filter((r) => r.height > 0 && r.width > 0)
  return rects.some((r) => {
    const hit = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!hit && (hit === el || el.contains(hit) || hit.contains(el))
  })
}
async function photograph(page, row, root, dir, index) {
  const link = parsePostLink(row.url || root, 'threads')
  if (!matchesPost(page.url(), link.id)) {
    await page.goto('https://www.threads.com' + new URL(link.url).pathname, {
      waitUntil: 'domcontentloaded',
      timeout: navigationBudget,
    })
    if (!matchesPost(page.url(), link.id)) return
  }
  const match = page.getByText(row.text.trim(), { exact: true }).first()
  await match.waitFor({ state: 'visible', timeout: matchBudget })
  if (
    !row.url &&
    row.author &&
    !(await match.evaluate((el, author) => {
      const maxAncestors = 9,
        surroundingText = 1100
      const handle = author.toLowerCase().replace(/^@/, '')
      for (
        let parent = el.parentElement, depth = 0;
        parent && depth < maxAncestors;
        parent = parent.parentElement, depth++
      ) {
        if (parent.innerText.length > el.innerText.length + surroundingText) break
        if (
          [...parent.querySelectorAll('a[href]')].some(
            (a) => a.pathname.toLowerCase() === '/@' + handle,
          )
        )
          return true
      }
      return false
    }, row.author))
  )
    return
  if (!index)
    await page
      .locator('time')
      .nth(1)
      .waitFor({ state: 'attached', timeout: matchBudget })
      .catch(() => {})
  await match.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  if (!(await match.evaluate(unobscured))) return
  const file = join(dir, 'threads-' + index + '.png')
  const region = await match.evaluate((el) => {
    const b = el.getBoundingClientRect(),
      w = el.ownerDocument.defaultView
    const pad = 22,
      above = 56,
      below = 50,
      cardWidth = 636
    const left = Math.max(0, Math.min(b.left - pad, w.innerWidth - cardWidth))
    return [
      left,
      Math.max(0, b.top - above),
      Math.min(w.innerWidth, left + cardWidth),
      Math.min(w.innerHeight, b.bottom + below),
    ].map(Math.round)
  })
  const frame = await page.screenshot({ animations: 'disabled', timeout: matchBudget })
  if (!matchesPost(page.url(), link.id) || !(await match.evaluate(unobscured))) return
  await writeFile(file, frame)
  await writeFile(file + '.focus.json', JSON.stringify(region))
  return file
}
export async function captureThreadScreens({
  rows,
  root,
  dir,
  mode,
  source,
  download,
  signal,
  launch = () => firefox.launch({ headless: true, timeout: navigationBudget }),
}) {
  const paths = rows.map(() => null)
  // Publisher-supplied captures stay on the feed's origin and use the same bounded, DNS-checked downloader as media.
  if (source.type === 'threads_feed') {
    for (const [i, r] of rows.entries()) {
      if (!r.screenshotUrl) continue
      const file = join(dir, 'provided-' + i)
      try {
        const u = new URL(r.screenshotUrl),
          origin = new URL(source.locator)
        if (u.origin !== origin.origin) continue
        const data = await download({
          url: u.href,
          allowedHosts: [origin.hostname],
          destination: file,
          maxBytes: maxImageBytes,
          signal,
        })
        if (['image/jpeg', 'image/png', 'image/webp'].includes(data.mime)) paths[i] = file
      } catch {
        signal?.throwIfAborted()
      }
    }
  }
  if (paths.some((p) => !p)) {
    let browser
    const limit = AbortSignal.timeout(captureBudget)
    const abort = signal ? AbortSignal.any([signal, limit]) : limit
    const close = () => {
      browser?.close().catch(() => {})
    }
    try {
      abort.throwIfAborted()
      browser = await launch()
      abort.addEventListener('abort', close, { once: true })
      abort.throwIfAborted()
      const context = await browser.newContext({
        viewport: { width: 1024, height: 1050 },
        locale: 'vi-VN',
        serviceWorkers: 'block',
        acceptDownloads: false,
      })
      await context.route('**/*', (route) => {
        const req = route.request(),
          url = req.url()
        const reading =
          ['GET', 'HEAD'].includes(req.method()) ||
          (req.method() === 'POST' &&
            /^https:\/\/(www\.)?threads\.(com|net)\/(?:api\/graphql|ajax\/bulk-route-definitions)\/?(?:\?|$)/.test(
              url,
            ))
        return allowed(url) && reading && !['media', 'websocket'].includes(req.resourceType())
          ? route.continue()
          : route.abort()
      })
      await context.routeWebSocket('**/*', (socket) => socket.close())
      const page = await context.newPage()
      for (const [i, row] of rows.entries()) {
        abort.throwIfAborted()
        if (paths[i]) continue
        const permalink = row.url ? parsePostLink(row.url, 'threads') : null
        const author =
          row.author || (permalink && new URL(permalink.url).pathname.split('/')[1].slice(1))
        const rootReply = i && permalink && author ? { ...row, url: undefined, author } : null
        const alternatives = rootReply
          ? matchesPost(page.url(), parsePostLink(root, 'threads').id)
            ? [rootReply, row]
            : [row, rootReply]
          : [row]
        for (const candidate of alternatives) {
          try {
            paths[i] = (await photograph(page, candidate, root, dir, i)) || null
          } catch {
            abort.throwIfAborted()
          }
          if (paths[i]) break
        }
        if (!paths[i] && !i && !matchesPost(page.url(), parsePostLink(root, 'threads').id)) break
      }
    } catch {
      signal?.throwIfAborted()
    } finally {
      abort.removeEventListener('abort', close)
      await browser?.close().catch(() => {})
    }
  }
  if (mode === 'required' && paths.some((p) => !p))
    sourceError(
      'Chưa có đủ ảnh thật khớp từng lời đọc. Kiểm tra liên kết, cung cấp ảnh trong feed hoặc đổi sang chế độ ưu tiên ảnh thật.',
    )
  return paths
}
