import test from 'node:test'
import assert from 'node:assert/strict'
import { captureThreadScreens } from '../backend/sources/thread-screens.mjs'
const root = 'https://www.threads.com/@demo/post/TEST'
test('trusted feed captures stay on origin and absent screenshots stay visible as missing', async () => {
  const job = {
    rows: [
      { text: 'Chủ đề', screenshotUrl: 'https://example.org/a.png' },
      { text: 'Phản hồi', screenshotUrl: 'https://other.example/b.png' },
    ],
    root,
    dir: '.',
    source: { type: 'threads_feed', locator: 'https://example.org/feed' },
    download: async ({ url }) => {
      assert.equal(url, 'https://example.org/a.png')
      return { mime: 'image/png' }
    },
    launch: async () => {
      throw Error('Unavailable')
    },
  }
  const paths = await captureThreadScreens({ ...job, mode: 'prefer' })
  assert.ok(paths[0])
  assert.equal(paths[1], null)
  await assert.rejects(captureThreadScreens({ ...job, mode: 'required' }), /ảnh thật/)
})
