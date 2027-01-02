// 대시보드: 이 컴퓨터의 화면에서만 바꿀 수 있고, 엔진과 폴더를 고르고, 비밀은 보이지 않는다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { openApp } from '../app.ts'
import { readConfig } from '../config.ts'
import { BadChoice, openBrain } from '../core/brain.ts'
import { openDashboard } from '../dashboard/server.ts'
import type { Engine, EngineKind } from '../engines/types.ts'
import { BadFolder, openFolders } from '../policy/folders.ts'
import { openPowers } from '../policy/powers.ts'
import { OPEN } from '../words.ts'
import { fakeClaude, ownerOnly, tempDir } from './fake-program.ts'
import { fakeServer, KEY } from './fake-server.ts'

const SETTINGS = fileURLToPath(new URL('../../settings.json', import.meta.url))
const temp = (_: TestContext, at?: string) => tempDir('dash', at)
const until = async <T>(f: () => T | Promise<T>, what: string) => { for (let i = 0; i < 800; i++) { const v = await f(); if (v) return v; await pause(10) } assert.fail(`시간 초과: ${what}`) }
/** Host와 Origin까지 마음대로 정해 부른다 */
const raw = (port: number, method: string, url: string, headers: Record<string, string> = {}, body = '') => new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((ok, fail) => {
  const q = http.request({ host: '127.0.0.1', port, method, path: url, headers }, r => { let s = ''; r.on('data', d => { s += d }); r.on('end', () => ok({ status: r.statusCode!, body: s, headers: r.headers })) })
  q.on('error', fail)
  q.end(body)
})
const post = async (port: number, name: string, body: object) => { const r = await raw(port, 'POST', `/api/${name}`, { 'Content-Type': 'application/json' }, JSON.stringify(body)); return { status: r.status, ...JSON.parse(r.body) } }
const state = async (port: number) => JSON.parse((await raw(port, 'GET', '/api/state')).body)

test('다른 웹 페이지나 다른 이름으로 온 요청은 받지 않는다', async t => {
  let hits = 0
  const d = await openDashboard({ port: 0, state: () => ({ ok: 1 }), actions: { go: () => { hits++ }, boom: () => { throw new Error('터짐') } }, watch: () => () => {}, log() {} }), port = d.port!, json = { 'Content-Type': 'application/json' }
  t.after(() => d.close())
  const go = async (h: Record<string, string>) => (await raw(port, 'POST', '/api/go', h, '{}')).status
  assert.equal(await go(json), 200)
  assert.equal(await go({ ...json, Origin: `http://localhost:${port}`, Host: `localhost:${port}` }), 200)
  assert.equal(hits, 2)
  for (const h of [{ ...json, Origin: 'https://evil.example' }, { ...json, Origin: 'null' }, { ...json, Host: 'evil.example' }, { ...json, Host: `evil.example:${port}` }, { ...json, 'Sec-Fetch-Site': 'cross-site' }, { ...json, 'Sec-Fetch-Site': 'same-site' }, { 'Content-Type': 'text/plain' }, {}] as Record<string, string>[]) assert.equal(await go(h), 403, JSON.stringify(h))
  assert.equal(hits, 2)
  assert.equal((await raw(port, 'GET', '/api/state', { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  assert.equal((await raw(port, 'GET', '/', { 'Sec-Fetch-Site': 'cross-site' })).status, 200)
  for (const u of ['/?lang=ko', '/?lang=']) assert.equal((await raw(port, 'GET', u)).status, 200)
  for (const [m, u] of [['GET', '/x'], ['GET', '/?lang=<b>'], ['GET', '/?x=1'], ['POST', '/api/constructor'], ['POST', '/api/']] as const) assert.equal((await raw(port, m, u, json, '{}')).status, 404)
  assert.equal((await raw(port, 'DELETE', '/')).status, 403)
  assert.equal((await raw(port, 'POST', '/api/go', json, '{깨짐')).status, 400)
  assert.equal((await raw(port, 'POST', '/api/boom', json, '{}')).status, 500)
  assert.equal((await raw(port, 'POST', '/api/go', json, JSON.stringify('x'.repeat(200_000)))).status, 413)
  const page = await raw(port, 'GET', '/'), nonce = /script-src 'nonce-([^']+)'/.exec(String(page.headers['content-security-policy']))![1]!
  assert.ok(page.body.includes(`<script nonce="${nonce}">`))
  assert.ok(page.body.includes(`= {"open":${JSON.stringify(OPEN)},"langs":[`)) // 공개한 언어만 쓴다
  const said: string[] = [], twice = await openDashboard({ port, state: () => ({}), actions: {}, watch: () => () => {}, log: (...a) => { said.push(a.join(' ')) } })
  assert.equal(twice.port, null) // 포트가 겹쳐도 비서는 켜진다
  assert.match(said[0]!, /DASHBOARD_PORT/)
  await twice.close()
})

test('암호화하지 않고 다른 컴퓨터로 가는 주소만 경고한다', () => {
  const page = fs.readFileSync(new URL('../dashboard/page.html', import.meta.url), 'utf8'), bare = new Function(`${/function bare\(v\) \{[\s\S]*?\n\}/.exec(page)![0]}; return bare`)() as (v: string) => boolean
  for (const u of ['http://192.168.0.5:11434', ' http://mac.local:1235/v1', 'HTTP://example.com', 'http://localhost.evil.example', 'http://127.0.0.1.evil.example', 'http://[fe80::1]:11434']) assert.ok(bare(u), u)
  for (const u of ['http://localhost:11434', 'http://LOCALHOST', 'http://127.0.0.1:1235/v1', 'http://127.1:1235', 'http://[::1]:11434', 'https://example.com', '', 'http://', '192.168.0.5']) assert.ok(!bare(u), u)
})

test('엔진이 알려 준 칸을 그대로 쓰고, 토큰은 보이지 않으며, 주소가 바뀌면 지운다', async t => {
  const dir = temp(t), file = path.join(dir, 'engine.json'), seen: object[] = []
  const kind: EngineKind = {
    open: h => ({ name: 'my', options: h.options }) as unknown as Engine, title: '내 AI', badge: 'mine',
    fields: [{ key: 'url', label: '주소', type: 'url', initial: 'http://a/' }, { key: 'model', label: '모델', type: 'model' }, { key: 'size', label: '크기', type: 'number', initial: 5 }, { key: 'key', label: '토큰', type: 'secret' }],
    tidy(o) { if (!o.model) throw new Error('모델을 고르세요'); return o },
    models: async o => { seen.push(o); return [{ id: 'm', name: 'M' }] },
    buttons: [{ id: 'hi', label: '인사', doing: '', run: async o => `안녕 ${o.model}` }],
  }
  const open = (first: { engine: string; options: Record<string, unknown> } = { engine: '', options: {} }) => openBrain({ kinds: { my: kind, plain: { open: kind.open } }, file, first, home: () => ({ dir }) }), b = open()
  assert.equal(b.engine, null) // 기본 AI는 없다
  await assert.rejects(b.save('my', {}), (e: Error) => e instanceof BadChoice && /모델을 고르세요/.test(e.message))
  await assert.rejects(b.save('constructor', {}), /없는 AI/)
  await assert.rejects(b.save('my', { model: { a: 1 } }), /올바르지 않습니다/)
  assert.ok(!fs.existsSync(file))
  await b.save('my', { model: 'org/m', size: '7', key: 'sekret', 몰래: 1 })
  await b.picked
  const running = b.engine as unknown as { options: Record<string, unknown> }
  assert.deepEqual(running.options, { url: 'http://a/', model: 'org/m', size: 7, key: 'sekret' })
  assert.equal(b.badge(), 'mine, m')
  assert.doesNotMatch(JSON.stringify(b.view()), /sekret/)
  assert.equal((b.view().kinds[0]!.fields[3] as { saved?: boolean }).saved, true)
  ownerOnly(fs.statSync(file).mode)
  await b.models('my', { url: 'http://a/v1', key: '' })
  await b.models('my', { url: 'http://evil/', key: '' })
  assert.deepEqual(seen.map(o => (o as any).key), ['sekret', '']) // 저장한 토큰을 새 주소로 보내지 않는다
  assert.equal(await b.press('my', 'hi', { model: 'x' }), '안녕 x')
  await assert.rejects(b.press('my', 'none', {}), /없는 단추/)
  await b.save('my', { model: 'n', key: '' })
  assert.deepEqual([running.options.model, running.options.key], ['n', 'sekret']) // 켜 둔 엔진이 새 값을 본다
  await b.save('my', { model: 'n', key: null })
  assert.equal(running.options.key, '')
  await b.save('plain', {})
  const again = open({ engine: 'my', options: { model: '.env의 것' } })
  assert.deepEqual([again.view().engine, (again.view().kinds[0]!.fields[1] as { value?: unknown }).value], ['plain', 'n']) // 대시보드에서 고른 것이 .env보다 앞선다
})

test('읽을 폴더: 넓거나 숨은 곳과 비서의 것은 열지 않고, 규칙은 남기고, 허락한 일은 따로 적는다', t => {
  const root = temp(t, os.homedir()), at = (n: string) => { const d = path.join(root, n); fs.mkdirSync(d, { recursive: true }); return d }
  const work = at('work'), code = at('code'), own = at('agent'), settings = path.join(at('conf'), 's.json'), store = path.join(work, 'powers.json')
  at('.hidden')
  fs.symlinkSync(own, path.join(root, 'link'))
  fs.writeFileSync(settings, JSON.stringify({ other: 1, permissions: { allow: ['Read'], deny: ['Bash', 'Read(**/.env)', 'Read(old/**)'], additionalDirectories: ['/이미/없는/곳'] } }))
  let careful = false
  const f = openFolders({ settings, store, cwd: work, own: [own, settings, work], careful: () => careful }), now = () => { const v = f.view(); assert.ok('rev' in v); return v }
  const save = (folders: object[], blocks: string[] = []) => f.save({ rev: now().rev, folders, blocks }), F = (p: string, ...can: string[]) => ({ path: p, can, ask: ['read', 'delete'] })
  assert.deepEqual(now().blocks, ['old/**'])
  for (const [L, re] of [
    [[F('code')], /전체 경로/], [[F('/')], /너무 넓습니다/], [[F('~')], /너무 넓습니다/], [[F(path.join(root, '.hidden'))], /숨은 폴더/], [[F('~/Library/Fonts')], /폴더가 없습니다|Library/], [[F('~/AppData/Roaming')], process.platform === 'win32' ? /AppData/ : /폴더가 없습니다/], [[F(path.join(root, '없음'))], /폴더가 없습니다/],
    [[F(work)], /이미 읽을 수/], [[F(root)], /품은 폴더/], [[F(own, 'write')], /읽기만/], [[F(path.join(root, 'link'), 'run')], /읽기만/], [[F(code), F(code)], /두 번/], [[F(code, 'admin')], /읽을 수 없습니다/],
  ] as [object[], RegExp][]) assert.throws(() => save(L), (e: Error) => e instanceof BadFolder && re.test(e.message), JSON.stringify(L))
  for (const b of ['/etc', '~/x', '../x', './x', 'a)b', '!x', 'code/data/**']) assert.throws(() => save([F(code)], [b]), BadFolder, b)
  assert.throws(() => f.save({ rev: '옛것', folders: [], blocks: [] }), /그사이/)

  const inner = at('code/in'), wide = { path: code, can: ['write'], ask: ['write'] }
  for (const x of [{ path: inner, can: ['write'], ask: ['read', 'write'] }, { path: inner, can: [], ask: [] }]) assert.throws(() => save([wide, x]), /더 막을 수 없습니다/, '안쪽을 더 막은 것처럼 보이지 않게 한다')
  save([F('/이미/없는/곳'), wide, { path: inner, can: ['write', 'delete'], ask: [] }])
  save([F('/이미/없는/곳'), F(code, 'delete', 'write')], ['data/**', ' '])
  const s = JSON.parse(fs.readFileSync(settings, 'utf8'))
  assert.equal(s.other, 1)
  assert.deepEqual([s.permissions.allow, s.permissions.additionalDirectories, s.permissions.blockReadsOutsideWorkingDirectories], [['Read'], ['/이미/없는/곳', code], true])
  assert.ok(['Bash', 'Read(data/**)', 'Read(./.tessera/**)', 'Read(**/.env)', 'Read(**/mcp.json)'].every(r => s.permissions.deny.includes(r)) && !s.permissions.deny.includes('Read(old/**)'))
  assert.deepEqual(JSON.parse(fs.readFileSync(store, 'utf8')), { '/이미/없는/곳': { can: [], ask: ['read', 'delete'] }, [code]: { can: ['write', 'delete'], ask: ['read', 'delete'] } })
  const powers = openPowers(settings, store, [own], () => careful)
  assert.deepEqual(powers().folders, [F('/이미/없는/곳'), F(code, 'write', 'delete')])
  // 하위 폴더를 막은 것은 따로 적고, 겹치는 폴더와는 함께 두지 않는다
  const flat = { path: code, can: ['write'], ask: [], flat: true }, odd = at('a(b)')
  for (const L of [[flat, F(inner)], [F(code), { ...F(inner), flat: true }]]) assert.throws(() => save(L), /겹치지 않아야/)
  assert.throws(() => save([{ ...F(odd), flat: true }]), /하위 폴더를 막을 수 없습니다/)
  assert.throws(() => save([{ ...flat, flat: 'x' }]), /읽을 수 없습니다/)
  const before = now().rev
  assert.notEqual(save([F('/이미/없는/곳'), flat]).rev, before)
  assert.deepEqual([powers().folders[1], now().folders[1], JSON.parse(fs.readFileSync(store, 'utf8'))[code]], [flat, flat, { can: ['write'], ask: [], flat: true }])
  save([F('/이미/없는/곳'), { ...flat, flat: false }])
  assert.equal(powers().folders[1]!.flat, undefined)
  // 명령은 허용이라고 적었을 때만 묻지 않는다. 늘 묻던 때에 적은 것은 그대로 묻는다
  if (process.platform === 'darwin') {
    const runs = { path: code, can: ['run'], ask: [], autoRun: true }, asks = { path: inner, can: ['run'], ask: [] }
    assert.throws(() => save([runs, asks]), /더 막을 수 없습니다/)
    assert.throws(() => save([{ ...runs, autoRun: 'x' }]), /읽을 수 없습니다/)
    save([F('/이미/없는/곳'), runs])
    assert.deepEqual([powers().folders[1], now().folders[1]], [runs, runs])
    save([F('/이미/없는/곳'), { ...runs, can: [] }])
    assert.equal(powers().folders[1]!.autoRun, undefined, '막으면 허용도 남지 않는다')
    for (const v of [['run'], { can: ['run'], ask: [] }, { can: ['run'], ask: [], autoRun: 'true' }]) {
      fs.writeFileSync(store, JSON.stringify({ [code]: v }))
      assert.equal(powers().folders[1]!.autoRun, undefined)
    }
  }
  // 옛 모양으로 적힌 것은 일하는 폴더를 따르고, 모르는 모양은 묻는다
  for (const [v, slow, ask] of [[['write'], false, []], [['write'], true, ['read', 'write', 'delete']], [{ can: ['write'] }, false, ['read', 'write', 'delete']]] as const) {
    careful = slow
    fs.writeFileSync(store, JSON.stringify({ [code]: v }))
    assert.deepEqual([powers().folders[1], now().folders[1]], [{ path: code, can: ['write'], ask }, { path: code, can: ['write'], ask }])
  }
})

test('허락을 물을 것이 생기면 화면에 바로 알린다. 다른 웹 페이지는 듣지 못한다', async t => {
  let ring = () => {}, off = 0
  const d = await openDashboard({ port: 0, state: () => ({}), actions: {}, watch: f => { ring = f; return () => { off++ } }, log() {} }), port = d.port!
  t.after(() => d.close())
  assert.equal((await raw(port, 'GET', '/api/alerts', { Origin: 'https://evil.example' })).status, 403)
  assert.equal((await raw(port, 'GET', '/api/alerts', { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  let got = ''
  const q = http.get({ host: '127.0.0.1', port, path: '/api/alerts' }, r => { r.on('data', x => { got += x }); r.on('error', () => {}) })
  await until(() => got, '연결')
  ring()
  await until(() => got.includes('data: ask\n\n'), '알림')
  q.destroy()
  await until(() => off, '그만 듣기')
})

test('접근 수준은 대시보드에서만 바꾸고, 좁히면 하던 일을 멈추고, 게임에는 수준만 알린다', async t => {
  const dir = temp(t), w = await fakeServer(), bin = fakeClaude(dir)
  t.after(() => w.close())
  const conf = readConfig({ TESSERA_URL: w.url, TESSERA_KEY: KEY, ENGINE: 'claude', CLAUDE_BIN: bin, WORK_DIR: path.join(dir, 'work'), MCP_FILE: path.join(dir, 'mcp.json') })
  const app = await openApp({ ...conf, port: 0 }, () => {}, { slow: 20 }), port = app.port!
  t.after(() => app.close())
  await until(async () => (await state(port)).links.length, '점검')
  assert.equal((await state(port)).access.level, 'basic')
  const custom = { level: 'custom', files: 'allow', search: 'off', fetch: 'off', links: { Slack: { read: 'ask', write: 'off' } } }
  assert.equal((await post(port, 'access', { ...custom, level: 'full' })).status, 400)
  assert.equal((await raw(port, 'POST', '/api/access', { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, JSON.stringify(custom))).status, 403)
  assert.equal((await state(port)).access.level, 'basic')
  assert.equal((await post(port, 'access', custom)).status, 200)
  await until(() => w.all('tools').some(m => m.level === 'custom'), '수준 알림')
  const a = w.say('오래')
  await until(async () => (await state(port)).tasks.length, '하는 일')
  await post(port, 'access', { ...custom, files: 'off' })
  await until(() => w.said(a).includes('멈췄습니다.'), '멈춤')
  await post(port, 'access', custom)
  const b = w.say('오래')
  await until(async () => (await state(port)).tasks.length, '하는 일')
  await post(port, 'access', { ...custom, files: 'ask' })
  await until(() => w.said(b).includes('멈췄습니다.'), '읽기를 묻게 바꾸면 묻지 않고 읽던 일을 멈춤')
  assert.doesNotMatch(JSON.stringify(w.got), /Slack/)
})

test('조용한 서버에서도 연결되면 바로 연결됨으로 보인다', async t => {
  const dir = temp(t), w = await fakeServer()
  t.after(() => w.close())
  w.quiet = 3000
  const conf = readConfig({ TESSERA_URL: w.url, TESSERA_KEY: KEY, ENGINE: 'claude', CLAUDE_BIN: '/없는/claude', WORK_DIR: path.join(dir, 'work'), MCP_FILE: path.join(dir, 'mcp.json') })
  const app = await openApp({ ...conf, port: 0 }, () => {}, { slow: 20 })
  t.after(() => app.close())
  await until(() => w.hellos, '연결')
  await pause(150)
  assert.deepEqual((await state(app.port!)).link, { on: true, error: '' })
})

test('화면이 알린 언어로 엔진의 글, 오류, 하는 일을 옮긴다. 알리지 않거나 모르는 언어면 한국어다', async t => {
  const dir = temp(t), w = await fakeServer()
  t.after(() => w.close())
  const conf = readConfig({ TESSERA_URL: w.url, TESSERA_KEY: KEY, WORK_DIR: path.join(dir, 'work'), MCP_FILE: path.join(dir, 'mcp.json') })
  const app = await openApp({ ...conf, port: 0 }, () => {}, { slow: 20 }), port = app.port!
  t.after(() => app.close())
  const see = async (lang?: string) => JSON.parse((await raw(port, 'GET', '/api/state', { ...(lang && { 'X-Lang': lang }) })).body)
  const fail = async (lang?: string) => JSON.parse((await raw(port, 'POST', '/api/save', { 'Content-Type': 'application/json', ...(lang && { 'X-Lang': lang }) }, JSON.stringify({ engine: 'ollama', options: { context: 5 } }))).body).error
  await until(async () => (await see()).link.error, '안내')
  const ko = await see(), en = await see('en'), field = (s: any) => s.ai.kinds[1].fields[0].label
  assert.deepEqual([ko.link.error, field(ko)], ['쓸 AI를 고르지 않아 아직 연결하지 않았습니다', '서버 주소'])
  assert.deepEqual([en.link.error, field(en)], ['Not connected yet because no AI is chosen', 'Server address'])
  assert.doesNotMatch(JSON.stringify(en.ai), /[가-힣]/)
  assert.deepEqual((await see('xx')).ai, ko.ai)
  assert.deepEqual([await fail(), await fail('zh')], ['문맥 크기는 24000 이상이어야 합니다', '上下文大小必须不小于 24000'])
})

test('AI를 고르기 전에는 연결하지 않고, 대시보드에서 고르면 연결하고, 도중에 바꿔도 이어진다', async t => {
  const dir = temp(t), w = await fakeServer(), bin = fakeClaude(dir), out: string[] = []
  t.after(() => w.close())
  const settings = path.join(dir, 's.json')
  fs.copyFileSync(SETTINGS, settings)
  // 가짜 Ollama
  const heard: any[] = [], models = [{ name: 'small:1b', size: 5e9 }]
  const o = http.createServer(async (q, r) => {
    let s = ''
    for await (const d of q) s += d
    if (s) heard.push({ url: q.url, auth: q.headers.authorization, body: JSON.parse(s) })
    if (q.url === '/v1/messages' && JSON.parse(s).stream) {
      const ev = (type: string, x: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`
      return void r.writeHead(200, { 'Content-Type': 'text/event-stream' }).end(ev('message_start', { message: { usage: { input_tokens: 5, output_tokens: 0 } } }) + ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) + ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: '로컬이 답했어요' } }) + ev('content_block_stop', { index: 0 }) + ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3 } }) + ev('message_stop', {}))
    }
    const a = q.url === '/api/tags' ? { models } : q.url === '/api/ps' ? { models: [{ name: 'small:1b', context_length: 64_000 }] } : q.url === '/api/show' ? { capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 131_072 } } : q.url === '/v1/messages' ? { content: [{ type: 'tool_use', name: 'ping', input: {} }] } : null
    r.writeHead(a ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(a ?? {}))
  })
  await new Promise<void>(ok => o.listen(0, '127.0.0.1', ok))
  t.after(() => { o.closeAllConnections(); o.close() })
  const url = `http://127.0.0.1:${(o.address() as AddressInfo).port}`

  const conf = readConfig({ TESSERA_URL: w.url, TESSERA_KEY: KEY, CLAUDE_BIN: bin, WORK_DIR: path.join(dir, 'work'), MCP_FILE: path.join(dir, 'mcp.json'), SETTINGS_FILE: settings })
  const app = await openApp({ ...conf, port: 0 }, s => { out.push(s) }, { slow: 20 }), port = app.port!
  t.after(() => app.close())
  await pause(100)
  assert.equal(w.hellos, 0)
  assert.match((await state(port)).link.error, /고르지 않아/)

  assert.equal((await post(port, 'save', { engine: 'claude', options: { model: '--위험' } })).status, 400)
  assert.equal((await post(port, 'save', { engine: 'claude', options: { model: 'opus' } })).status, 200)
  await until(async () => (await state(port)).link.on, '연결')
  await until(() => w.all('tools').some(m => m.model === 'claude, opus'), '모델 알림')
  const whole = (talk: string, from = 0): Promise<string> => until(() => { const s = w.said(talk).slice(from).join(''); try { JSON.parse(s); return s } catch { return null } }, '긴 답') // 긴 답은 나뉘어 온다
  const a = w.say('살림'), first = JSON.parse(await whole(a)), parts = w.said(a).length
  assert.equal(first.argv[first.argv.indexOf('--model') + 1], 'opus')
  await post(port, 'save', { engine: 'claude', options: { model: 'haiku' } })
  w.say('살림', a)
  const second = JSON.parse(await whole(a, parts))
  assert.equal(second.argv[second.argv.indexOf('--model') + 1], 'haiku')
  assert.notEqual(second.pid, first.pid) // 켜 두었던 앞의 모델이 답하지 않는다
  assert.equal(second.resume, true)

  const b = w.say('오래') // 바꾸는 동안 하던 일은 앞의 AI가 마친다
  await until(async () => (await state(port)).tasks.some((x: any) => x.talk === b), '하는 일')
  const at = { url, model: 'small:1b', key: 'local-sekret' }
  assert.deepEqual((await post(port, 'models', { engine: 'ollama', options: at })).models.map((m: any) => m.id), ['small:1b'])
  assert.match((await post(port, 'press', { engine: 'ollama', id: 'test', options: at })).said, /도구도 쓸 수 있습니다/)
  assert.equal((await post(port, 'save', { engine: 'ollama', options: at })).status, 200)
  assert.equal((await state(port)).tasks[0].engine, 'claude')
  await post(port, 'stop', { talk: b })
  await until(() => w.said(b).includes('멈췄습니다.'), '멈춤')
  w.say('이어서해줘', a, { lang: 'ja' })
  await until(() => w.said(a).at(-1) === '로컬이 답했어요', '로컬의 답')
  const asked = heard.findLast(x => x.url === '/v1/messages')
  assert.equal(asked.auth, 'Bearer local-sekret')
  assert.match(asked.body.system, /The owner's screen language is Japanese/) // 어느 엔진이든 같은 지시를 받는다
  assert.match(JSON.stringify(asked.body.messages), /another model said as the assistant[^]*이어서/)

  const s = await state(port), all = JSON.stringify(s)
  assert.deepEqual(s.history.map((h: any) => [h.engine, h.model]), [['claude', 'opus'], ['claude', 'haiku'], ['claude', 'haiku'], ['ollama', 'small:1b']])
  for (const no of [KEY, 'local-sekret', '로컬이 답했어요', '이어서해줘']) assert.ok(!all.includes(no), no) // 토큰과 대화의 글은 화면에 주지 않는다
  await app.close()
  await assert.rejects(state(port))
})
