import test from 'node:test'
import assert from 'node:assert/strict'
import { acquireSource, validateSource } from '../backend/sources/index.mjs'

const host = 'https://journal.example.com',
  listing = host + '/author/jane',
  root = host + '/robots.txt'
const src = (settings = {}) => ({ type: 'public_html', locator: listing, settings })
const dated = '2026-11-28T02:00:00Z'
function website(pages) {
  const calls = []
  async function read(url, opts) {
    const u = new URL(url)
    assert.ok(opts.allowedHosts.includes(u.hostname))
    assert.equal(opts.token, undefined)
    await opts.beforeRequest?.(u, opts.signal)
    calls.push(url)
    const value = pages[url]
    if (value instanceof Error) throw value
    if (value === undefined) throw Object.assign(Error('missing'), { upstreamStatus: 404 })
    return { url, text: value, mime: url === root ? 'text/plain' : 'text/html' }
  }
  return { calls, read }
}
const run = (site, s = src()) => acquireSource({ source: s, readPage: site.read })
const card = (path, title) =>
  '<article><h2><a href="' +
  path +
  '">' +
  title +
  '</a></h2><time datetime="' +
  dated +
  '"></time><p>Full body</p></article>'
test('HTML source crawls author listing and linked posts within configured path; duplicates, blocked paths and off-site links are ignored', async () => {
  const a = host + '/posts/a',
    b = host + '/posts/b'
  const list =
    '' +
    card('/posts/a/?utm_medium=test', 'First') +
    card('/posts/a', 'First') +
    card('/other', 'Unrelated') +
    '<main><h2><a href="/posts/b">Second</a></h2><h2><a href="/posts/blocked">Secret</a></h2><h2><a href="https://outside.example.com/posts/c">Elsewhere</a></h2></main>'
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsArticle',
        url: b,
        datePublished: dated,
        headline: 'Second',
        articleBody: 'Details',
      },
      {
        '@type': 'BlogPosting',
        url: host + '/posts/recommended',
        datePublished: dated,
        headline: 'Other author',
      },
    ],
  }
  const site = website({
    [root]: 'User-agent: KenhStudio\nDisallow: /posts/blocked',
    [listing]: list,
    [b]: '<script type="application/ld+json">' + JSON.stringify(ld) + '</script>',
  })
  const rows = await run(site, src({ pathPrefix: '/posts/' }))
  assert.deepEqual(rows.map((r) => r.externalId).sort(), [a, b])
  assert.ok(rows.every((r) => r.publishedAt === new Date(dated).toISOString()))
  assert.equal(rows.find((r) => r.externalId === b).body, 'Details')
  assert.deepEqual(site.calls, [root, listing, b])
})
test('robots denial, unavailable policy and login/JS shell are reported; absent robots allows public HTML', async () => {
  const denied = website({ [root]: 'User-agent: *\nDisallow: /author/' })
  await assert.rejects(run(denied), /robots.txt/)
  assert.deepEqual(denied.calls, [root])
  const bad = website({ [root]: Object.assign(Error('no'), { upstreamStatus: 503 }) })
  await assert.rejects(run(bad), /robots.txt/)
  for (const [html, err] of [
    ['<title>Log in to Facebook</title>', /đăng nhập/],
    ['<div id="root"></div>', /JavaScript/],
    ['<article><h2><a href="/x">No date</a></h2></article>', /ngày đăng/],
  ])
    await assert.rejects(run(website({ [listing]: html, [host + '/x']: '<html></html>' })), err)
  const telegram =
    '<div class="tgme_widget_message"><div class="tgme_widget_message_text">Public channel update</div><a class="tgme_widget_message_date" href="/channel/9"><time datetime="' +
    dated +
    '">10:00</time></a></div>'
  const [post] = await run(website({ [listing]: telegram }))
  assert.equal(post.title, 'Public channel update')
  assert.equal(post.url, host + '/channel/9')
})
test('path and URL validation; detail reads have a fixed budget', async () => {
  for (const pathPrefix of ['https://bad.test/', '//host', '/foo?token=1'])
    assert.throws(() => validateSource(src({ pathPrefix })))
  assert.throws(() => validateSource({ ...src(), locator: listing + '?token=123' }))
  const urls = Array.from({ length: 10 }, (_, i) => host + '/posts/' + i)
  const site = website({
    [listing]: urls.map((u) => '<h2><a href="' + u + '">Post</a></h2>').join(''),
    ...Object.fromEntries(urls.map((u) => [u, '<html><body>empty</body></html>'])),
  })
  await assert.rejects(run(site, src({ pathPrefix: '/posts/' })))
  assert.equal(site.calls.length, 6)
})

test('custom card layout selects author entries and excludes unrelated articles', async () => {
  const div =
    '<div class="post-card"><a class="permalink" href="/story">Story</a><abbr class="date" title="' +
    dated +
    '">Today</abbr><div class="copy">Selected body</div></div>'
  const [{ title, body, url }] = await run(
    website({ [listing]: div + card('/other', 'Other author') }),
    src({
      cardSelector: '.post-card',
      linkSelector: '.permalink',
      dateSelector: '.date',
      bodySelector: '.copy',
    }),
  )
  assert.equal(url, host + '/story')
  assert.equal(title, 'Story')
  assert.equal(body, 'Selected body')
  assert.throws(() => validateSource(src({ bodySelector: '.copy' })))
})
