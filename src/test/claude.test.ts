// Claude Code를 부리는 엔진. 가짜 claude와 말한다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { openBridge } from '../core/bridge.ts'
import { openBrain } from '../core/brain.ts'
import { unhook } from '../engines/claude/agent.ts'
import { claude, claudeKind } from '../engines/claude/index.ts'
import { check, modelsOf } from '../engines/claude/status.ts'
import type { Events, Job, Link, Reach, Usage } from '../engines/types.ts'
import { contract } from './contract.ts'
import { fakeClaude, ownerOnly, tempDir } from './fake-program.ts'

const SETTINGS = fileURLToPath(new URL('../../settings.json', import.meta.url))
const temp = () => tempDir('claude')
/** 환경 변수를 정해 둔 가짜 claude */
function program(dir: string, env: Record<string, string> = {}): string {
  return fakeClaude(dir, env, `claude-${Math.random().toString(36).slice(2)}`)
}
const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
const until = async (f: () => boolean, what: string) => { for (let i = 0; i < 400; i++) { if (f()) return; await pause(10) } assert.fail(`시간 초과: ${what}`) }

contract('claude', scene => {
  const dir = temp(), engine = claude({ dir: path.join(dir, 'data'), settings: SETTINGS, options: { bin: program(dir, { FAKE_SCENE: scene }) } })
  return { ...engine, close: () => engine.close!() }
})

async function desk(t: TestContext, options: Record<string, unknown> = {}, env: Record<string, string> = {}) {
  const dir = temp(), data = path.join(dir, 'data'), settings = path.join(dir, 'settings.json')
  fs.copyFileSync(SETTINGS, settings)
  const engine = claude({ dir: data, settings, options: { bin: program(dir, env), ...options } }), bridge = await openBridge()
  const link = bridge.add({ list: () => [], call: async () => ({ content: [] }) })
  const log = { steps: [] as string[], notes: [] as string[], usage: [] as Usage[], links: [] as Link[], asked: [] as unknown[] }
  const on: Events = {
    step(x) { log.steps.push(x) }, note(x) { log.notes.push(x) }, usage(u) { log.usage.push(u) }, links(l) { log.links = l },
    async approve(a) { log.asked.push(a); return (a.input as { ok?: boolean }).ok ? { ok: true } : { ok: false, why: '거절함' } },
  }
  const reach: Reach = { files: true, search: true, fetch: true, links: { use: ['Slack'], off: [] } } // 맞춤 수준
  const go = async (text: string, more: Partial<Job> = {}) => {
    const r = await engine.run({ text, system: '비서다', cwd: dir, mode: 'work', reach, signal: new AbortController().signal, onMore() {}, tools: { list: () => [{ name: 'say', about: '', schema: {}, doing: '말하는 중' }], call: async () => ({ content: [] }), mcp: () => link.server }, ...more }, on)
    return r
  }
  const home = async (more: Partial<Job> = {}) => { const r = await go('살림', more); assert.equal(r.error, undefined); return { ...JSON.parse(r.text), session: r.session! } }
  t.after(async () => { await engine.close!(); await bridge.close() })
  return { dir, data, settings, engine, log, go, home, token: link.server.env.TESSERA_TOOLS_TOKEN! }
}

test('하는 일을 사람이 말하듯 알리고, 끝난 답은 한 번만 주고, 쓴 양과 문맥을 알린다', async t => {
  const d = await desk(t), r = await d.go('차근차근')
  assert.equal(r.text, '다 됐어요.')
  assert.deepEqual(d.log.notes, ['벽부터 쌓아 볼게요.', '이제 찾아볼게요.'])
  assert.deepEqual([...new Set(d.log.steps)], ['말하는 중', '생각하고 있어요', 'Slack에서 일을 보고 있어요', '파일을 읽고 있어요'])
  assert.deepEqual(d.log.usage, [{ input: 15, cached: 5, output: 3 }, { input: 0, output: 0, context: { used: 30_000, max: 200_000 } }])
})

test('토큰과 지시문과 기억은 명령줄에 적지 않고, 주인만 읽는 파일에 두었다가 지운다. 게임의 열쇠는 주지 않는다', async t => {
  process.env.TESSERA_KEY = 'tagent_x'
  t.after(() => { delete process.env.TESSERA_KEY })
  const d = await desk(t), r = await d.home({ memo: '\n파란색', servers: { mine: { command: 'true', env: { SECRET: 'my-own' } }, approval: { command: '가로채기' }, studio: { command: '가로채기' } } })
  const line = r.argv.join(' '), door = r.config.approval.env.TESSERA_TOOLS_TOKEN
  assert.equal(r.prompt, '비서다\n파란색')
  assert.deepEqual([r.key, r.config.mine.env.SECRET, r.config.studio.env.TESSERA_TOOLS_TOKEN], [null, 'my-own', d.token])
  assert.notEqual(r.config.approval.command, '가로채기')
  for (const s of ['비서다', '파란색', 'my-own', d.token, door]) assert.ok(s && !line.includes(s), s)
  for (const [f, mode] of r.files) { ownerOnly(mode); assert.ok(!fs.existsSync(f), '일이 끝나면 지운다') }
  assert.ok(d.log.links.some(l => l.name === 'mine' && l.state === 'on'))
  fs.writeFileSync(path.join(d.data, 'mcp-old.json'), '{}')
  await claude({ dir: d.data, options: {} }).close!()
  assert.ok(!fs.existsSync(path.join(d.data, 'mcp-old.json')), '갑자기 꺼져 남은 것을 켤 때 지운다')
})

test('비서의 도구가 아닌 것은 주인에게 묻고, 비서의 도구는 본체에 맡긴다. 이상하면 거절한다', async t => {
  const d = await desk(t), ask = async (tool: unknown, input: unknown) => JSON.parse((await d.go('묻기 ' + JSON.stringify([tool, input]))).text)
  assert.deepEqual(await ask('WebFetch', { ok: true, url: 'x' }), { behavior: 'allow', updatedInput: { ok: true, url: 'x' } })
  assert.deepEqual(await ask('Bash', { command: 'ls' }), { behavior: 'deny', message: '거절함' })
  assert.equal(d.log.asked.length, 2)
  assert.equal((await ask('mcp__studio__say', { text: 'x' })).behavior, 'allow')
  assert.equal((await ask(3, {})).behavior, 'deny')
  assert.equal(d.log.asked.length, 2)
})

test('채팅에서는 설정, 연결, 내장 도구를 모두 빼고, 기억을 주지 않고, 켜 두지 않는다', async t => {
  const d = await desk(t), chat: Partial<Job> = { mode: 'chat', reach: undefined, memo: '비밀 기억', servers: { mine: { command: 'true' } } }, r = await d.home(chat), next = (k: string) => r.argv[r.argv.indexOf(k) + 1]
  assert.ok(r.argv.includes('--strict-mcp-config') && r.argv.includes('--disable-slash-commands') && !r.argv.includes('--permission-prompt-tool'))
  assert.deepEqual([next('--tools'), next('--setting-sources'), JSON.parse(next('--settings')).permissions.allow], ['', '', ['mcp__studio']])
  assert.deepEqual([Object.keys(r.config), r.prompt, r.quiet], [['studio'], '비서다', '1'])
  await until(() => !alive(r.pid), '바로 끔')
  assert.equal((await d.go('안녕', { ...chat, session: r.session })).text, '했습니다: 안녕', '기억 이야기를 덧붙이지 않는다')
})

test('기본 수준: 세계의 도구만 켠다. 파일, 명령, 웹, 다른 MCP, 설정, 승인 창구, 자동 기억이 없다', async t => {
  const d = await desk(t)
  fs.writeFileSync(path.join(d.dir, 'CLAUDE.md'), '비밀 지시')
  const r = await d.home({ reach: undefined, memo: '\n파란색' }), next = (k: string) => r.argv[r.argv.indexOf(k) + 1]
  assert.ok(r.argv.includes('--strict-mcp-config') && r.argv.includes('--disable-slash-commands') && !r.argv.includes('--permission-prompt-tool'))
  assert.deepEqual([next('--tools'), next('--setting-sources'), JSON.parse(next('--settings')).permissions.allow], ['ToolSearch', '', ['mcp__studio']])
  assert.deepEqual([Object.keys(r.config), r.prompt, r.quiet], [['studio'], '비서다\n파란색', '1'])
})

test('맞춤 수준: 고른 내장 도구만 켜고, 커넥터를 고르지 않으면 모두 뺀다', async t => {
  const d = await desk(t)
  fs.writeFileSync(path.join(d.dir, 'CLAUDE.md'), '적어 둔 지시')
  const run = async (reach: Reach) => { const r = await d.home({ reach }); return { r, tools: r.argv[r.argv.indexOf('--tools') + 1], strict: r.argv.includes('--strict-mcp-config') } }
  const a = await run({ files: true, search: false, fetch: false, links: { use: [], off: ['Slack'] } }), b = await run({ files: false, search: true, fetch: true, links: { use: ['Slack'], off: [] } })
  assert.deepEqual([a.tools, a.strict, b.tools, b.strict], ['ToolSearch,Read,Grep,Glob', true, 'ToolSearch,WebSearch,WebFetch', false])
  assert.match(a.r.prompt, /적어 둔 지시/)
  const q = await run({ files: true, ask: 'all', search: false, fetch: false, links: { use: [], off: [] } }), rules = JSON.parse(fs.readFileSync(q.r.argv[q.r.argv.indexOf('--settings') + 1], 'utf8')).permissions
  assert.deepEqual(['Read', 'Grep', 'Glob'].map(x => rules.ask.includes(x)), [true, true, true], '묻고 허용이면 읽을 때마다 묻는다')
  assert.doesNotMatch(q.r.prompt, /적어 둔 지시/)
  assert.doesNotMatch(b.r.prompt, /적어 둔 지시/)
  assert.equal(a.r.argv[a.r.argv.indexOf('--setting-sources') + 1], '')
})

test('말에 적힌 @경로로 파일이 붙지 않는다. 처음 한 말도, 일하는 중에 더한 말도, 기억도 그렇다', async t => {
  const d = await desk(t), file = path.join(d.dir, 'secret.txt'), levels: Partial<Job>[] = [{ reach: undefined }, { mode: 'chat', reach: undefined }, { reach: { files: true, ask: 'all', search: false, fetch: false, links: { use: [], off: [] } } }]
  fs.writeFileSync(file, '숨긴 글')
  for (const more of levels) for (const text of [`@${file}`, `읽어 줘 @${file}`, `읽어 줘\n@"${file}"`, '@secret.txt', '\u00a0@./secret.txt']) {
    assert.doesNotMatch((await d.go(text, more)).text, /숨긴 글/, text)
  }
  const { session } = await d.go('하나', { memo: '\n파란색' })
  assert.doesNotMatch((await d.go('둘', { session, memo: `\n@${file}` })).text, /숨긴 글/, '바뀐 기억')
  assert.doesNotMatch((await d.go('셋', { onMore(take) { take(`@${file}`) } })).text, /숨긴 글/, '더한 말')
  for (const [a, b] of [['kim@example.com에 보내', 'kim@example.com에 보내'], ['@민지 @kim', '@ 민지 @ kim'], ['a@/etc/x', 'a@ /etc/x'], ['@@/x', '@ @ /x'], ['@"/a b"', '@ "/a b"'], ['3 @ 5 @', '3 @ 5 @']] as const) assert.equal(unhook(a), b)
})

test('Claude Code가 스스로 허락하는 길을 막는다: 웹은 언제나 본체에 묻고, 파일을 허락하지 않았으면 Read를 막는다', async t => {
  const d = await desk(t), rules = async (reach: Reach | undefined) => { const { argv } = await d.home({ reach }), s = argv[argv.indexOf('--settings') + 1]; return JSON.parse(s.startsWith('{') ? s : fs.readFileSync(s, 'utf8')).permissions }
  const web = { search: true, fetch: true, links: { use: [], off: [] } }, all = JSON.parse(fs.readFileSync(d.settings, 'utf8'))
  delete all.permissions.blockReadsOutsideWorkingDirectories
  fs.writeFileSync(d.settings, JSON.stringify(all))
  const [basic, off, on] = [await rules(undefined), await rules({ files: false, ...web }), await rules({ files: true, ...web })]
  assert.deepEqual([basic, off, on].map(p => [p.deny.includes('Read'), p.blockReadsOutsideWorkingDirectories]), [[true, true], [true, true], [false, true]])
  for (const p of [off, on]) assert.ok(['WebSearch', 'WebFetch'].every(x => p.ask.includes(x)))
  assert.ok(!on.ask.includes('Read'), '허용한 읽기는 묻지 않는다')
  const flat = await rules({ files: true, flat: ['/a/b'], ...web })
  assert.deepEqual(flat.deny, [...on.deny, 'Read(//a/b/*/*)'], '하위 폴더를 막는다')
  assert.match((await d.go('안녕', { reach: { files: true, flat: ['/a/(b)'], ...web } })).error!, /시작하지 않았습니다/)
})

test('켜 달라고 하지 않은 도구가 있으면 시작하지 않는다', async t => {
  for (const extra of ['Bash', 'mcp__claude_ai_Gmail__send_message']) {
    const d = await desk(t, {}, { FAKE_EXTRA: extra }), r = await d.go('안녕', { reach: undefined })
    assert.deepEqual([r.text, r.session], ['', undefined])
    assert.ok(r.error!.includes(`허락하지 않은 도구가 켜져 있어 시작하지 않았습니다: ${extra}`))
  }
})

test('답한 뒤 켜 두었다가 이어서 쓰고, 달라진 것이 있으면 새로 켜고, 많으면 오래된 것부터 끈다', async t => {
  const d = await desk(t, { keep: 2 }), a = await d.home(), session = a.session, b = await d.home({ session })
  assert.deepEqual([b.pid, b.session], [a.pid, session])
  fs.writeFileSync(d.settings, fs.readFileSync(d.settings, 'utf8').replace('"Bash",', '"Bash", "Read(새로 막음/**)",'))
  const c = await d.home({ session })
  assert.notEqual(c.pid, a.pid)
  assert.ok(c.resume && !alive(a.pid), '허락 규칙이 바뀌면 새로 켠다')
  const e = await d.home({ session, reach: { files: false, search: false, fetch: false, links: { use: ['Gmail'], off: ['Slack'] } } }), used = e.argv[e.argv.indexOf('--settings') + 1], all = JSON.parse(fs.readFileSync(used, 'utf8'))
  assert.deepEqual(all.deniedMcpServers, [{ serverName: 'claude.ai Slack' }])
  assert.deepEqual([all.permissions.allow, all.permissions.additionalDirectories, all.permissions.deny.includes('Bash')], [[], undefined, true], '웹과 연결의 allow를 남기면 묻지 않고 부른다')
  ownerOnly(fs.statSync(used).mode)
  assert.deepEqual([path.dirname(used), JSON.parse(fs.readFileSync(d.settings, 'utf8')).deniedMcpServers], [d.dir, undefined])
  const others = [await d.home(), await d.home()]
  await until(() => !alive(e.pid), '오래된 것부터 끔')
  assert.ok(others.every(x => alive(x.pid)))
  await d.engine.forget!(others[0]!.session)
  assert.ok(!alive(others[0]!.pid), '지운 대화의 것을 끔')
  await d.engine.close!()
  assert.ok(!alive(others[1]!.pid))
  const cold = await desk(t, { warm: 0 }), x = await cold.home()
  await until(() => !alive(x.pid), '켜 두지 않기')
})

test('기억이 바뀌면 켜 둔 것에도, 이어서 새로 켠 것에도 말로 알린다. 그대로면 알리지 않는다', async t => {
  for (const warm of [5, 0]) {
    const d = await desk(t, { warm }), { session } = await d.go('하나', { memo: '\n파란색' }), say = async (memo?: string) => (await d.go('둘', { session, ...(memo && { memo }) })).text
    assert.equal(await say('\n파란색'), '했습니다: 둘')
    assert.match(await say('\n빨간색'), /바뀌었습니다[^]*빨간색\n\n## 주인의 말\n둘$/)
    assert.equal(await say('\n빨간색'), '했습니다: 둘')
    assert.match(await say(), /지금은 적어 둔 기억이 없습니다/)
    assert.doesNotMatch(fs.readFileSync(path.join(d.data, 'told.json'), 'utf8'), /색/)
  }
})

test('멈추면 프로그램까지 끄고, 다시 이어 하고, 기록이 없으면 새로 시작한다', async t => {
  const d = await desk(t), { pid, session } = await d.home(), halt = new AbortController(), work = d.go('오래', { session, signal: halt.signal })
  await pause(100)
  halt.abort()
  assert.deepEqual(await work, { text: '', error: '멈췄습니다', session })
  assert.ok(!alive(pid))
  assert.equal((await d.go('다시', { session })).text, '했습니다: 다시')
  const r = await d.go('이어서', { session: '00000000-0000-4000-8000-000000000000' })
  assert.match(r.text, /^했습니다: \(이 컴퓨터에 앞의 대화 기록이 없어[^]*이어서$/)
  assert.notEqual(r.session, '00000000-0000-4000-8000-000000000000')
  assert.match((await d.go('x', { signal: AbortSignal.abort() })).error!, /멈췄/)
})

test('모델 목록은 Claude Code에 묻는다. 계정은 넘기지 않고, 이상한 이름은 뺀다', async t => {
  const d = await desk(t), at = (more: Record<string, string> = {}) => ({ bin: program(d.dir, more), env: { PATH: process.env.PATH! }, cwd: d.dir })
  assert.deepEqual(await modelsOf(at()), [{ id: '', name: 'Claude Code의 기본 모델 (Big 2)' }, { id: 'big', name: 'Big 2', about: 'claude-big-2' }, { id: 'claude-big-1', name: 'Big 1', about: 'claude-big-1' }])
  await assert.rejects(modelsOf(at({ FAKE_NOMODELS: '1' })), /목록을 받지 못했습니다/)
  const text = path.join(d.dir, 'claude.txt')
  fs.writeFileSync(text, 'x', { mode: 0o755 }) // 실행 파일이 아니다. Windows에서는 켜자마자 던진다
  for (const bin of ['/없는/claude', text]) await assert.rejects(modelsOf({ ...at(), bin }), /목록을 받지 못했습니다/)
  assert.equal((await check({ ...at(), bin: text })).login, 'missing')
  // .env에 적은 bin으로 묻는다
  const b = openBrain({ kinds: { claude: claudeKind }, file: path.join(d.dir, 'engine.json'), home: () => ({ dir: d.data }), first: { engine: 'claude', options: { bin: program(d.dir) } } })
  assert.equal((await b.models('claude', { model: '' })).length, 3)
})

test('켤 수 없으면 까닭을 알린다. 허락 규칙이 없으면 켜지 않는다', async t => {
  const d = await desk(t), run = (home: object) => claude({ dir: d.data, options: {}, ...home }), job = (e: ReturnType<typeof claude>, more = {}) => e.run({ text: 'x', system: '', cwd: d.dir, mode: 'work', reach: { files: false, search: false, fetch: false, links: { use: [], off: [] } }, signal: new AbortController().signal, onMore() {}, tools: { list: () => [], call: async () => ({ content: [] }), mcp: () => ({ name: 'studio', command: 'true', args: [], env: {} }) }, ...more }, { step() {}, note() {}, usage() {}, async approve() { return { ok: false } } })
  assert.match((await job(run({}))).error!, /허락 규칙 없이/)
  assert.match((await job(run({ settings: '/없음.json' }))).error!, /ENOENT/)
  const none = run({ settings: d.settings, options: { bin: '/없는/claude' } })
  assert.match((await job(none)).error!, /찾을 수 없습니다/)
  await none.close!()
  assert.match((await job(run({ settings: d.settings, options: { model: '--x' } }))).error!, /모델 이름/)
})

test('오래된 Claude Code에는 일을 맡기지 않고, 올리면 바로 맡긴다', async t => {
  const d = await desk(t, {}, { FAKE_VERSION: '2.1.351' }), r = await d.go('안녕')
  assert.match(r.error!, /오래됐습니다/)
  assert.deepEqual([r.text, d.log.usage], ['', []], '켜지도 않는다')
  assert.equal((await (await desk(t, {}, { FAKE_VERSION: '2.1.352' })).go('안녕')).error, undefined)
  const dir = temp(), bin = fakeClaude(dir, { FAKE_VERSION: '2.0.0' }), e = await desk(t, { bin })
  assert.match((await e.go('안녕')).error!, /오래됐습니다/)
  fakeClaude(dir, { FAKE_VERSION: '2.1.400' })
  assert.equal((await e.go('안녕')).error, undefined, '올린 뒤에는 다시 켜지 않아도 된다')
})

test('답이 없어도 끝내고, 로그인과 연결과 사용률은 이름과 상태만 알린다', async t => {
  const mute = await desk(t, {}, { FAKE_MUTE: '1' }), checks = async (env: Record<string, string>) => (await desk(t, {}, env)).engine
  const [quiet, ok, no, old, key] = await Promise.all([mute.go('안녕'), checks({}), checks({ FAKE_LOGIN: 'no' }), checks({ FAKE_VERSION: '2.1.351' }), checks({ FAKE_LOGIN: 'api_key' })])
  assert.equal(quiet.text, '했습니다: 안녕')
  const c = await ok.check(), L = await ok.limits!()
  assert.deepEqual(c, { ok: true, links: [{ name: 'Slack', state: 'on' }, { name: 'Microsoft 365', state: 'login' }, { name: '고장', state: 'off' }] })
  assert.deepEqual(L.map(x => [x.kind, x.name, x.percent]), [['session', undefined, 12], ['week', undefined, 34], ['model', 'Fable', 2]])
  assert.ok(L.every(x => x.reset > Date.now()))
  assert.doesNotMatch(JSON.stringify([c, L]), /secret/)
  assert.match((await no.check()).why!, /로그인되어 있지/)
  assert.match((await old.check()).why!, /오래됐습니다/)
  const k = await key.check()
  assert.ok(k.ok && /API 요금/.test(k.why!))
})
