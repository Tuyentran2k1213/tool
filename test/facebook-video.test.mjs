import test from 'node:test'
import assert from 'node:assert/strict'
import { studioDestination } from '../frontend/extension/link.mjs'
import { parsePostLink } from '../backend/sources/conversation-links.mjs'
import { videoDownload } from '../backend/sources/facebook-video.mjs'
import { topicSettings, acceptsTopic, withOutputTags } from '../backend/automation/topics.mjs'

test('handoff accepts video permalinks, removes tracking and sends neither HTML nor credentials', () => {
  for (const path of [
    '/123/videos/pcb.98/12345',
    '/nick/videos/12345/',
    '/reel/12345',
    '/watch/?v=12345',
  ]) {
    const url = new URL(path, 'https://m.facebook.com')
    url.searchParams.set('fbclid', 'tracking')
    const opened = new URL(studioDestination(url.href))
    assert.equal(opened.origin, 'https://tool.allinonecr7.com')
    const clean = new URLSearchParams(opened.hash.slice(1)).get('facebook')
    assert.equal(parsePostLink(clean, 'facebook').url, 'https://www.facebook.com/watch/?v=12345')
    assert.ok(!clean.includes('tracking'))
  }
  for (const url of [
    'chrome://newtab',
    'https://www.facebook.com.evil.example/reel/1',
    'https://u:p@facebook.com/reel/1',
    'https://facebook.com/',
  ])
    assert.equal(studioDestination(url), null)
})
test('Graph file requires the same video, an HTTPS Meta media host and a file grant', async () => {
  for (const response of [
    { id: '43', source: 'https://cdn.fbcdn.net/a' },
    { id: '42' },
    { id: '42', source: 'https://fbcdn.net.evil.example/a' },
    { id: '42', source: 'http://cdn.fbcdn.net/a' },
  ]) {
    await assert.rejects(videoDownload(async () => response, '42'))
  }
})
test('empty filters accept all, output tags are idempotent and normalize Unicode', () => {
  const item = { title: 'Tin tức', body: '#ĐiệnẢnh'.normalize('NFD') }
  assert.ok(acceptsTopic({}, item))
  const topic = topicSettings({
    keywords: 'tin tuc',
    sourceTags: 'ĐiệnẢnh',
    outputTags: '#ĐiệnẢnh, gaming, GAMING',
  })
  assert.ok(acceptsTopic(topic, item))
  const once = withOutputTags(item.body, topic)
  assert.equal(withOutputTags(once, topic), once)
  assert.throws(() => topicSettings({ sourceTags: '#GTA 6' }))
})
