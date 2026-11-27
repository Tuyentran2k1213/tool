import test from 'node:test'
import assert from 'node:assert/strict'
import { openStore } from '../backend/storage.mjs'
import { createAI, rewrite, translateCues } from '../backend/automation/ai.mjs'

const fixtures = [
  [
    'gemini',
    'generativelanguage.googleapis.com',
    'x-goog-api-key',
    (v) => ({
      candidates: [{ content: { parts: [{ text: v }] } }],
      usageMetadata: { promptTokenCount: 15, candidatesTokenCount: 4 },
    }),
  ],
  [
    'anthropic',
    'api.anthropic.com',
    'x-api-key',
    (v) => ({ content: [{ type: 'text', text: v }], usage: { input_tokens: 15, output_tokens: 4 } }),
  ],
  ['openai', 'api.openai.com', 'Authorization', chatResponse],
  ['xai', 'api.x.ai', 'Authorization', chatResponse],
  [
    'ollama',
    '127.0.0.1',
    '',
    (v) => ({ message: { content: v }, prompt_eval_count: 15, eval_count: 4 }),
  ],
]
function chatResponse(content) {
  return { choices: [{ message: { content } }], usage: { prompt_tokens: 15, completion_tokens: 4 } }
}
for (const [provider, host, header, envelope] of fixtures) {
  test(
    provider + ' editorial contract, cache isolation, quota and private configuration',
    async (t) => {
      const store = openStore(':memory:', 'test-editorial-secret'.repeat(2))
      t.after(() => store.db.close())
      const requests = []
      const ai = createAI(store, {
        fetchImpl: async (url, init) => {
          requests.push(init)
          assert.equal(new URL(url).hostname, host)
          assert.doesNotMatch(url, /credential-123/)
          if (header) assert.ok(init.headers[header].includes('credential-123'))
          assert.equal(init.redirect, 'error')
          assert.ok(init.signal)
          return Response.json(envelope(JSON.stringify({ title: 'Bản tin', bodies: ['Tóm tắt.'] })))
        },
      })
      const spec = { id: 'r', aiProvider: provider, dailyBudget: 1 },
        item = { title: 'Source', body: 'A new game' },
        targets = [{ platform: 'x', format: 'text', instruction: 'Ngắn' }]
      for (const wid of ['a', 'b']) {
        ai.save(wid, {
          provider,
          model: 'example-model',
          secret: header ? 'credential-123' : undefined,
          limit: 1,
        })
        const ctx = { wid, recipe: spec }
        const draft = await rewrite(ai, ctx, item, targets)
        assert.deepEqual(await rewrite(ai, ctx, item, targets), draft)
        assert.equal(ai.list(wid)[0].outputTokens, 4)
        await assert.rejects(rewrite(ai, ctx, { ...item, body: 'Second' }, targets), { status: 409 })
      }
      assert.equal(requests.length, 2)
    },
  )
}
test('translation batches preserve timestamps; a malformed result consumes a reserved call and never enters cache', async (t) => {
  const store = openStore(':memory:', 'test-translation-secret'.repeat(2))
  t.after(() => store.db.close())
  let fail = false
  const ai = createAI(store, {
    fetchImpl: async (_url, req) => {
      const input = JSON.parse(JSON.parse(req.body).messages[1].content)
      return Response.json(
        chatResponse(JSON.stringify({ lines: fail ? [] : input.lines.map((x) => 'Việt ' + x) })),
      )
    },
  })
  const wid = 'A',
    provider = 'xai',
    ctx = { wid, recipe: { aiProvider: provider, id: 'r', dailyBudget: 10 } },
    cues = Array.from({ length: 25 }, (_, i) => ({ start: i, end: i + 1, text: String(i) }))
  ai.save(wid, { provider, model: 'm', secret: 'test', limit: 10 })
  const out = await translateCues(ai, ctx, cues, 'en')
  assert.deepEqual(out.at(-1), { start: 24, end: 25, text: 'Việt 24' })
  assert.equal(ai.list(wid)[0].usedToday, 2)
  fail = true
  await assert.rejects(translateCues(ai, ctx, [{ start: 1, end: 2, text: 'Again' }], 'zh'), {
    status: 400,
  })
  assert.equal(ai.list(wid)[0].usedToday, 3)
  assert.equal(store.db.prepare('SELECT count(*) n FROM auto_cache').get().n, 2)
  ai.save(wid, { provider, model: 'm', secret: null })
  assert.equal(ai.list(wid)[0].hasKey, false)
})
