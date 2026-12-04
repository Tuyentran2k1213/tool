import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdtemp, copyFile, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { once } from 'node:events'
import { deviceArtifact, deviceRoute, initDevices } from '../backend/devices.mjs'
import { readyAgent, askAgent } from '../backend/agent-ai.mjs'

function setup(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY,workspace_id TEXT,name TEXT);
    CREATE TABLE members(workspace_id TEXT,user_id TEXT,role TEXT);
    CREATE TABLE delivery_jobs(id TEXT,workspaceId TEXT,accountId TEXT,platform TEXT,format TEXT,
      title TEXT,body TEXT,mediaUrl TEXT,scheduledAt INTEGER,status TEXT);
    INSERT INTO accounts VALUES ('alpha','one','Page A'),('beta','one','Page B'),('gamma','two','Page C');
    INSERT INTO members VALUES ('one','alice','owner'),('one','bob','admin'),('two','eve','owner');
    INSERT INTO delivery_jobs VALUES ('A','one','alpha','facebook','text','Title','Copy me','',0,'awaiting_manual'),
      ('B','one','beta','facebook','text','Other account','Hidden','',0,'awaiting_manual'),
      ('C','two','gamma','facebook','text','Other workspace','Hidden','',0,'awaiting_manual'),
      ('D','one','alpha','facebook','text','Already done','Hidden','',0,'published');`)
  initDevices(db)
  const user = { id: 'alice', workspaceId: 'one', role: 'owner' }
  const route = (method, path, fields = {}) =>
    deviceRoute({ db, method, path, user, origin: 'http://127.0.0.1:3000', ...fields })
  return { db, user, route }
}

function seed(db, expires = Date.now() + 60000) {
  const code = 'a'.repeat(32)
  const digest = createHash('sha256').update(code).digest('hex')
  db.prepare(
    'INSERT INTO agent_devices(id,workspace_id,owner_id,name,code_hash,expires_at,created_at,account_ids) VALUES(?,?,?,?,?,?,?,?)',
  ).run(
    'abdc6210-891c-45f7-a574-37d1f8af86da',
    'one',
    'alice',
    'Test',
    digest,
    expires,
    Date.now(),
    '["alpha"]',
  )
  return code
}

test('pairing keeps the selected installation folder across claim and rejects invalid paths', (t) => {
  const { route } = setup(t)
  for (const root of [
    '../tmp',
    'D:/../x',
    'D:relative',
    "D:/a'b",
    '/tmp/$HOME',
    'C:/CON',
    '//server/share',
  ]) {
    assert.equal(
      route('POST', '/api/devices/pair', { body: { name: 'Invalid', installRoot: root } }).status,
      400,
    )
  }
  for (const [root, normalized, platform, folder] of [
    ['D:', 'D:\\', 'windows', 'D:\\KenhStudio\\agents\\'],
    ['E:/Công cụ', 'E:\\Công cụ', 'windows', 'E:\\Công cụ\\KenhStudio\\agents\\'],
    ['/Volumes/Data Drive', '/Volumes/Data Drive', 'unix', '/Volumes/Data Drive/kenh-studio/agents/'],
  ]) {
    const pair = route('POST', '/api/devices/pair', { body: { name: 'Laptop', installRoot: root } })
    assert.equal(pair.status, 201)
    const { id, code } = pair.data
    assert.ok(pair.data[platform].includes(folder + id))
    assert.equal(route('POST', '/api/device-agent/claim', { body: { code } }).status, 201)
    const device = route('GET', '/api/devices').data.devices.find((d) => d.id === id)
    assert.equal(device.installRoot, normalized)
    assert.ok(device.directories[platform].includes(folder + id))
  }
})

test('AI worker cannot serve a foreign workspace; cancellation and revoke invalidate an in-flight result', async (t) => {
  const { db, route } = setup(t)
  const { data: d } = route('POST', '/api/device-agent/claim', { body: { code: seed(db) } })
  const options = { deviceId: d.id, engine: 'ollama', model: 'fixture' }
  const send = (action, body) =>
    route('POST', '/api/device-agent/ai/' + action, { authorization: 'Bearer ' + d.token, body })
  send('poll', options)
  assert.throws(() => readyAgent(db, 'two', options, options.model), /Worker AI/)
  const control = new AbortController()
  const pending = askAgent(
    readyAgent(db, 'one', options, options.model),
    { system: 'test', data: {} },
    control.signal,
  )
  const { job } = send('poll', options).data
  control.abort()
  await assert.rejects(pending)
  assert.equal(send('result', { id: job.id, text: '{}' }).status, 409)
  const second = askAgent(readyAgent(db, 'one', options, options.model), { system: 'test', data: {} })
  assert.equal(send('poll', options).status, 200)
  assert.equal(route('DELETE', '/api/devices/' + d.id).status, 200)
  await assert.rejects(second)
  assert.equal(send('poll', options).status, 401)
})
test('device claim is single-use and access follows account assignments and membership', (t) => {
  const { db, route, user } = setup(t)
  const code = seed(db)
  const claim = () => route('POST', '/api/device-agent/claim', { body: { code } })
  const { data, status } = claim()
  assert.equal(status, 201)
  assert.equal(claim().status, 401)
  const auth = { authorization: 'Bearer ' + data.token }
  const heartbeat = () =>
    route('POST', '/api/device-agent/heartbeat', {
      ...auth,
      body: { platform: 'windows', openClawVersion: '2026.11.1' },
    })
  assert.equal(heartbeat().status, 200)
  const listing = route('GET', '/api/devices').data.devices[0]
  assert.equal(listing.online, true)
  assert.equal(listing.platform, 'windows')
  assert.ok(!JSON.stringify(listing).includes(data.token))
  assert.ok(!JSON.stringify(listing).includes(code))
  assert.deepEqual(
    route('GET', '/api/device-agent/jobs', auth).data.jobs.map((j) => [j.id, j.text]),
    [['A', undefined]],
  )
  assert.equal(route('GET', '/api/device-agent/jobs/A', auth).data.text, 'Copy me')
  assert.equal(route('GET', '/api/device-agent/jobs/B', auth).status, 404)
  const manage = '/api/devices/' + data.id
  assert.equal(route('DELETE', manage, { user: { ...user, id: 'bob', role: 'admin' } }).status, 404)
  assert.equal(route('PATCH', manage, { body: { accountIds: ['gamma'] } }).status, 400)
  assert.equal(route('PATCH', manage, { body: { accountIds: ['beta'] } }).status, 200)
  assert.deepEqual(
    route('GET', '/api/device-agent/jobs', auth).data.jobs.map((j) => j.id),
    ['B'],
  )
  db.exec("UPDATE members SET role='editor' WHERE user_id='alice'")
  assert.equal(heartbeat().status, 401)
})

test('invalid and expired claims; editor privilege; safe download and HTTPS', (t) => {
  const { db, route, user } = setup(t)
  assert.equal(route('POST', '/api/device-agent/claim', { body: { code: seed(db, 1) } }).status, 401)
  assert.equal(route('GET', '/api/devices').data.devices.length, 0)
  assert.equal(route('POST', '/api/devices/pair', { user: { ...user, role: 'editor' } }).status, 403)
  assert.equal(
    route('POST', '/api/devices/pair', { body: { name: 'Laptop' }, origin: 'http://studio.example' })
      .status,
    400,
  )
  assert.equal(deviceArtifact('/agent/download/../../../.env'), null)
})

const os = { win32: 'windows', linux: 'linux', darwin: 'darwin' }[process.platform]
const arch = { x64: 'amd64', arm64: 'arm64' }[process.arch]
const executable = deviceArtifact('/agent/download/' + os + '-' + arch)
const built = executable && existsSync(new URL('../agent/dist/checksums.json', import.meta.url))
test(
  'native client pairs, reports heartbeat and displays assigned handoff on HTTP loopback',
  { skip: !built, timeout: 20000 },
  async (t) => {
    const { db, route } = setup(t)
    let release
    const requested = new Promise((resolve) => {
      release = resolve
    })
    const server = http.createServer(async (req, res) => {
      let bytes = ''
      for await (const chunk of req) bytes += chunk
      const result = route(req.method, req.url, {
        authorization: req.headers.authorization,
        body: bytes ? JSON.parse(bytes) : {},
      })
      res.writeHead(result.status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(result.data))
      if (req.url === '/api/device-agent/jobs') release()
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    t.after(() => {
      server.closeAllConnections()
      server.close()
    })
    const origin = 'http://127.0.0.1:' + server.address().port
    const pair = route('POST', '/api/devices/pair', {
      body: { name: 'Native test', accountIds: ['alpha'] },
      origin,
    })
    assert.equal(pair.status, 201)
    assert.match(pair.data.windows, /Get-FileHash/)
    assert.match(pair.data.unix, /sha256sum/)
    assert.match(pair.data.windows, new RegExp(pair.data.code))
    assert.match(pair.data.unix, new RegExp(pair.data.code))
    const dir = await mkdtemp(path.join(tmpdir(), 'kenh-agent-test-'))
    const binary = path.join(dir, 'agent' + (os === 'windows' ? '.exe' : ''))
    await copyFile(executable, binary)
    const child = spawn(binary, ['connect', '--server', origin, '--code', pair.data.code], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    })
    const closed = once(child, 'close')
    t.after(async () => {
      child.kill()
      await closed
      await rm(dir, { recursive: true, force: true })
    })
    let output = ''
    child.stdout.on('data', (b) => {
      output += String(b)
    })
    await Promise.race([
      requested,
      closed.then(() => {
        throw Error('agent stopped before heartbeat')
      }),
    ])
    const state = JSON.parse(await readFile(path.join(dir, 'device.json'), 'utf8'))
    assert.equal(state.id, pair.data.id)
    assert.ok(!output.includes(state.token))
    assert.equal(db.prepare('SELECT platform FROM agent_devices WHERE id=?').get(state.id).platform, os)
    const detail = spawn(binary, ['show', 'A'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    })
    let content = ''
    detail.stdout.on('data', (b) => {
      content += String(b)
    })
    const [status] = await once(detail, 'close')
    assert.equal(status, 0)
    assert.match(content, /Copy me/)
    assert.match(output, /Page A/)
    assert.ok(!content.includes('Hidden'))
  },
)
