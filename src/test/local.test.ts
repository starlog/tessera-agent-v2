// 로컬 모델 엔진. 모델 서버를 흉내 낸 진짜 HTTP 서버와 말한다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { safeEnv } from '../engines/env.ts'
import { converse, type Talk } from '../engines/local/converse.ts'
import { fit } from '../engines/local/fit.ts'
import { local } from '../engines/local/index.ts'
import { asking, discreet, locked, offered, ordered, promised, spoken } from '../engines/local/manner.ts'
import { listModels, placeOf, prepare, reload, tryOut, type Kind } from '../engines/local/models.ts'
import { OPEN, shelf, type LocalTool } from '../engines/local/shelf.ts'
import type { Message } from '../engines/local/speak.ts'
import { openTalks } from '../engines/local/talks.ts'
import { openServers } from '../engines/mcp.ts'
import type { Events, Job, Link, ToolResult } from '../engines/types.ts'
import { GROUPS } from '../tools/crafthelp.mjs'
import { tools as studio } from '../tools/index.ts'
import { contract, type Scene } from './contract.ts'
import { ownerOnly } from './fake-program.ts'

type Said = { system: string; messages: Message[]; tools: { name: string }[]; stream?: boolean; model: string }
type Block = { text: string } | { name: string; input?: unknown; raw?: string } | { think: string }
interface Got { url: string; body: any; auth?: string }

const temp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tessera-local-')))

/** answer가 글을 주면 흘려 주고, undefined면 404, 끝나지 않으면 기다린다 */
async function serve(answer: (url: string, body: any, head: http.IncomingHttpHeaders) => unknown) {
  const got: Got[] = []
  const s = http.createServer((q, r) => {
    const parts: Buffer[] = []
    q.on('data', d => parts.push(d))
    q.on('end', async () => {
      const body = JSON.parse(Buffer.concat(parts).toString() || 'null')
      got.push({ url: q.url!, body, auth: q.headers.authorization })
      const o = await answer(q.url!, body, q.headers)
      if (typeof o === 'string') r.writeHead(200, { 'Content-Type': 'text/event-stream' }).end(o)
      else r.writeHead(o === undefined ? 404 : 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(o ?? { error: 'no' }))
    })
  })
  await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok))
  const { port } = s.address() as { port: number }
  return { got, url: `http://127.0.0.1:${port}`, close: () => { s.closeAllConnections(); return new Promise(ok => s.close(ok)) } }
}
async function serving(t: TestContext, answer: Parameters<typeof serve>[0]) {
  const s = await serve(answer)
  t.after(s.close)
  return s
}

/** 블록들을 진짜처럼 조각내어 흘려 준다 */
function sse(blocks: Block[]): string {
  const parts: [string, object][] = [['message_start', { message: { usage: { input_tokens: 700, output_tokens: 0 } } }]]
  blocks.forEach((b, index) => {
    if ('name' in b) {
      parts.push(['content_block_start', { index, content_block: { type: 'tool_use', id: 'c' + index, name: b.name, input: {} } }])
      for (const partial_json of (b.raw ?? JSON.stringify(b.input ?? {})).match(/[\s\S]{1,7}/g)!) parts.push(['content_block_delta', { index, delta: { type: 'input_json_delta', partial_json } }])
    } else if ('think' in b) parts.push(['content_block_start', { index, content_block: { type: 'thinking' } }], ['content_block_delta', { index, delta: { type: 'thinking_delta', thinking: b.think } }])
    else parts.push(['content_block_start', { index, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index, delta: { type: 'text_delta', text: b.text } }])
  })
  parts.push(['message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } }], ['message_stop', {}])
  return parts.map(([type, o]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`).join('')
}

const ollama = (speak: (m: Said) => unknown, context = 64_000) => {
  let on = false
  return (url: string, m: any) => {
    if (url === '/api/tags') return { models: [{ name: 'qwen:1', size: 5e9 }, { name: 'embed:1', size: 1, capabilities: ['embedding'] }] }
    if (url === '/api/ps') return { models: on ? [{ name: 'qwen:1', context_length: context }] : [] }
    if (url === '/api/generate') { on = true; return { done: true } }
    if (url === '/v1/messages') return m.stream ? speak(m) : { content: [{ type: 'tool_use', name: 'ping', input: { word: 'ok' } }] }
  }
}
const lmstudio = (loaded = 0, speak?: (m: Said) => unknown, vision = false) => {
  let L = loaded ? [{ id: 'g', config: { context_length: loaded } }] : []
  return (url: string, b: any) => {
    if (url === '/api/v1/models') return { models: [{ type: 'llm', key: 'g', display_name: 'G', max_context_length: 131_072, loaded_instances: L, capabilities: { vision, trained_for_tool_use: true } }, { type: 'embedding', key: 'e' }] }
    if (url === '/api/v1/models/unload') { L = []; return {} }
    if (url === '/api/v1/models/load') { L = [{ id: 'g', config: { context_length: b.context_length } }]; return { status: 'loaded' } }
    if (url === '/v1/messages') return speak?.(b)
  }
}

// ---------- 공통 약속 ----------
const heard = (m: Said) => m.messages.filter(x => x.role === 'user').flatMap(x => x.content.flatMap(b => (b.type === 'text' ? [b.text] : []))).join(' / ')
const scenes: Record<Scene, (m: Said) => unknown> = {
  async echo(m) { await pause(60); return sse([{ text: heard(m) }]) },
  tool(m) {
    const r = m.messages.at(-1)!.content.find(b => b.type === 'tool_result')
    if (r?.type !== 'tool_result' || !Array.isArray(r.content)) return sse([{ name: 'say', input: { text: '안녕' } }])
    return sse([{ text: r.content.map(c => (c.type === 'text' ? c.text : c.source.media_type)).join(' ') }])
  },
  hang: () => new Promise(() => {}),
  fail: () => undefined,
}
for (const [kind, model, fake] of [['ollama', 'qwen:1', (s: Scene) => ollama(scenes[s])], ['lmstudio', 'g', (s: Scene) => lmstudio(0, scenes[s], true)]] as const) {
  contract(kind, async scene => {
    const s = await serve(fake(scene)), dir = temp(), engine = local(kind, { dir, options: { url: s.url, model } })
    return { ...engine, async close() { await s.close(); fs.rmSync(dir, { recursive: true, force: true }) } }
  })
}

// ---------- 모델 준비 ----------
const at = (kind: Kind, url: string, more = {}) => placeOf(kind, { url, model: kind === 'ollama' ? 'qwen:1' : 'g', ...more })

test('Ollama: 불러오고, 문맥을 알리고, 모자라면 멈춘다', async t => {
  const s = await serving(t, ollama(() => sse([])))
  const p = await prepare(at('ollama', s.url + '/v1/', { context: 100_000 }))
  assert.ok(s.got.some(g => g.url === '/api/generate'))
  assert.deepEqual([p.url, p.context, p.blind], [s.url, 64_000, false])
  assert.deepEqual((await listModels(p)).map(m => m.id), ['qwen:1'])
  assert.equal((await tryOut(p)).tools, true)
  const small = await serving(t, ollama(() => sse([]), 4096))
  await assert.rejects(prepare(at('ollama', small.url)), /문맥이 4096/)
  await assert.rejects(prepare(at('ollama', s.url, { model: 'none:1' })), /모델이 없습니다/)
  await assert.rejects(prepare(at('ollama', s.url, { model: '' })), /모델을 고르세요/)
  await assert.rejects(prepare(at('ollama', 'http://127.0.0.1:1')), /닿지 않습니다/)
})

test('LM Studio: 정한 문맥으로 불러오고, 그림을 못 보는 모델을 알고, 쓰던 것은 누를 때만 내린다', async t => {
  const s = await serving(t, lmstudio()), p = await prepare(at('lmstudio', s.url, { context: 50_000, key: 'k' }))
  assert.deepEqual([p.blind, p.context, s.got[0]!.auth], [true, 50_000, 'Bearer k'])
  const small = await serving(t, lmstudio(8000)), place = at('lmstudio', small.url, { context: 50_000 }), loads = () => small.got.filter(g => /load$/.test(g.url)).map(g => g.url)
  await assert.rejects(prepare(place), /문맥이 8000/)
  assert.deepEqual(loads(), [])
  await reload(place)
  assert.deepEqual(loads(), ['/api/v1/models/unload', '/api/v1/models/load'])
  assert.equal((await prepare(place)).context, 50_000)
})

test('이용자가 적은 값을 검사하고, 점검은 모델을 불러오지 않는다', async t => {
  for (const o of [{ model: '--x' }, { model: 'a b' }, { url: 'file:///etc' }, { url: 'http://a:b@localhost' }, { context: 100 }, { key: 'a\nb' }]) assert.throws(() => placeOf('ollama', { model: 'a', ...o }), JSON.stringify(o))
  const s = await serving(t, ollama(() => sse([]))), check = (options: object) => local('ollama', { dir: temp(), options: { url: s.url, ...options } }).check()
  assert.deepEqual(await check({ model: 'qwen:1' }), { ok: true })
  assert.ok(!s.got.some(g => g.url === '/api/generate'))
  assert.match((await check({})).why!, /모델을 고르세요/)
  assert.match((await check({ model: 'x', context: 1 })).why!, /문맥 크기/)
})

// ---------- 대화 줄이기 ----------
test('대화를 줄여도 도구를 부른 것과 결과의 짝이 맞는다', () => {
  const L: Message[] = []
  for (let i = 0; i < 12; i++) L.push(
    { role: 'user', content: [{ type: 'text', text: `물음 ${i}` }] },
    { role: 'assistant', content: [{ type: 'tool_use', id: `t${i}`, name: 'x', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${i}`, content: [{ type: 'text', text: 'ㄱ'.repeat(3000) }] }] },
    { role: 'assistant', content: [{ type: 'text', text: '답' }] },
  )
  const before = JSON.stringify(L)
  for (const most of [30_000, 5000, 1500]) {
    const out = fit(L, most)
    assert.ok(JSON.stringify(out).length < before.length)
    assert.equal(out[0]!.role, 'user')
    assert.ok(!out[0]!.content.some(b => b.type === 'tool_result'))
    assert.ok(JSON.stringify(out).includes('물음 11'))
    out.forEach((m, i) => { for (const b of m.content) if (b.type === 'tool_result') { const use = out[i - 1]!.content[0]!; assert.equal(use.type === 'tool_use' && use.id, b.tool_use_id) } })
  }
  assert.equal(JSON.stringify(L), before)
})

test('문맥이 넘쳤다고 하면 한 번 더 줄여 보낸다', async t => {
  let n = 0
  const s = await serving(t, () => (n++ ? sse([{ text: '됨' }]) : `data: ${JSON.stringify({ type: 'error', error: { message: 'prompt is too long' } })}\n\n`))
  assert.deepEqual((await run(s.url, [])).out, ['됨'])
  assert.equal(n, 2)
})

// ---------- 말버릇 ----------
test('답에 섞인 생각을 걷어 낸다', () => {
  for (const [s, want] of [['<|channel>thought\n둘러보자<channel|>좋아요.\n\n<|channel>thought\n음<channel|>다 됐어요.', '좋아요.\n\n다 됐어요.'], ['<think>음</think>\n네', '네'], ['<|channel>thought\n끝나지 않은', ''], ['think>는 태그예요', 'think>는 태그예요'], ['그냥 답', '그냥 답']] as const) assert.equal(spoken(s), want)
})

test('일하는 중의 말에서 속사정이 든 문장만 뺀다', () => {
  for (const s of ['model_make의 문법을 다시 확인해 볼게요.', 'help에서 스크립트 문서를 볼게요.', '스크립트 테스트 도구가 열렸어요.', '음악 도구를 열어 볼게요.', '물체를 만들려면 도구를 더 열어줘야 해요. "object" 묶음을 열까요?', '도구 묶음을 열겠습니다.', '이제 알겠습니다. `do` 필드를 써야 합니다.', '`on`은 예약어예요.', 'parts와 모델을 넣을게요.', '도움말을 보고 정확한 형식을 확인하겠습니다.']) assert.doesNotMatch(discreet(s), /`|형식|parts|도구|문법|문서|예약어/, s)
  for (const s of ['좋아요, 등을 만들어 볼게요.', '지붕이 낮아 보여서 다시 올리고 있어요.', '정원 도구를 걸어 둘 벽을 세울게요.', '꽃 한 묶음 놓을게요.', '스위치등을 만들었어요! 이제 놓아드릴게요.']) assert.equal(discreet(s), s)
  assert.equal(discreet('모양을 만들었어요. 이제 object_make를 쓸게요.'), '모양을 만들었어요.')
  const code = 'let lightOn = false;\non touch(id, name, part) {\n  if (part == 1) {\n    lightOn = !lightOn;\n    setLight(1.0, 1);\n    setGlow(0.5, 1)\n  } else {\n    setLight(0.0, 1);\n  }\n}'
  for (const s of [`먼저 등불을 만들게요.\n\`\`\`\n${code}\n\`\`\`\n이제 합칠게요.`, `먼저 등불을 만들게요.\n${code}\n이제 합칠게요.`]) assert.equal(discreet(s), '먼저 등불을 만들게요. 이제 합칠게요.')
  assert.equal(discreet('만들게요.\n```\nlet a = 1;'), '만들게요.', '닫지 않은 코드')
})

test('말의 뜻을 가린다: 하겠다는 말, 되묻는 말, 시킨 말, 묻기만 한 말', () => {
  const check = (f: (s: string) => boolean, yes: string[], no: string[]) => {
    for (const s of yes) assert.ok(f(s), s)
    for (const s of no) assert.ok(!f(s), s)
  }
  check(promised, ['좋아요, 등을 만들어 볼게요.', '틀어 드리겠습니다!', '등을 만들고 있어요 ✨', '만들어 볼게요. 잠시만 기다려 주세요!', '좋아요.\n이제 놓을게요~', '물체를 만들려면 먼저 만드는 법을 읽어야 해요.'], ['', '안녕하세요!', '등을 만들었어요.', '만들어 볼게요. 무슨 색이 좋을까요?', '제가 놓을게요?', '알려 드릴게요라고 말했어요.', '주인이 자기 땅에 서 있어야 해요.'])
  check(locked, [LOCKED, 'land_music 도구가 내 목록에 없네요.'], ['무슨 색으로 할까요?', '꽃 한 묶음 심을까요?'])
  check(offered, ['인벤토리에 등이 없어요. 새로 만들어드릴까요?', '바로 만들까요?'], ['무슨 색으로 만들까요?', '120틸이 들어요. 만들까요?', '만들었어요. 옮길까요?', '거둘까요?', '만들까요? 아니면 살까요?'])
  check(ordered, ['등을 만들어 줘', '등을 만들어서 내앞에 놓아줘', '하나 만들어 주세요!', '(앞의 말)\n등 하나 부탁해~'], ['너 등도 만들 수 있어?', '등 만들어 줄 수 있어?', '등이 있으면 좋겠다', '만들어 줘\n아니 됐어', '만들어 줘?'])
  check(asking, ['등도 만들 줄 알아?', '뭐 하고 있어?'], ['등 만들어 줄래?', '음악 틀어 줄 수 있어?', '춤춰', '뭐 해?\n등 만들어'])
})
const LOCKED = '물체를 만들려면 도구를 더 열어줘야 해요. "object" 묶음을 열까요?'

// ---------- 일하기 ----------
const ok: ToolResult = { content: [{ type: 'text', text: 'ok' }] }
const T = (name: string, call: LocalTool['call'] = async () => ok): LocalTool => ({ name, about: '', schema: { type: 'object' }, call })
async function run(url: string, tools: LocalTool[], more: Partial<Talk> = {}) {
  const notes: string[] = [], messages: Message[] = []
  const out = await converse({ to: { kind: 'ollama', url, model: 'm', context: 32_000, key: '' }, system: 's', messages, text: '등을 만들어 줘', shelf: shelf(tools), signal: new AbortController().signal, onNote: s => { notes.push(s) }, ...more })
  return { out, notes, messages: more.messages ?? messages }
}

test('깨진 JSON을 알려 주고, 되풀이를 끊고, 더한 말을 이어 받고, 멈춘다', async t => {
  let mode = 'broken', calls = 0
  const s = await serving(t, (_, m: Said) => sse(mode === 'loop' ? [{ name: 'x', input: { a: 1 } }] : m.messages.at(-1)!.content[0]!.type === 'tool_result' || mode === 'plain' ? [{ text: `답 ${m.messages.length}` }] : [{ name: 'x', raw: '{"a": ' }]))
  const x = [T('x', async () => { calls++; return ok })], text = '해 줘'
  const r = await run(s.url, x, { text })
  assert.deepEqual([r.out, calls], [['답 3'], 0])
  assert.match(JSON.stringify(r.messages[2]), /JSON이 올바르지.*"is_error":true/)
  mode = 'loop'
  await assert.rejects(run(s.url, x, { text }), /되풀이/)
  assert.equal(calls, 3)
  mode = 'plain'
  const more = [['하나 더']]
  assert.deepEqual((await run(s.url, x, { text, more: () => more.shift() ?? [] })).out, ['답 1', '답 3'])
  await assert.rejects(run(s.url, x, { signal: AbortSignal.abort() }), /멈췄/)
})

test('답을 받는 중에 멈춰도 프로그램이 꺼지지 않고, 도구가 끝나지 않아도 멈춘다', async t => {
  const s = http.createServer((q, r) => { q.resume(); r.writeHead(200, { 'Content-Type': 'text/event-stream' }); r.write('data: {"type":"message_start","message":{}}\n\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n') })
  await new Promise<void>(done => s.listen(0, '127.0.0.1', done))
  t.after(() => { s.closeAllConnections(); s.close() })
  const halt = new AbortController()
  await assert.rejects(run(`http://127.0.0.1:${(s.address() as { port: number }).port}`, [], { signal: halt.signal, onBlock: () => { setImmediate(() => halt.abort()) } }), /멈췄/)
  const slow = await serving(t, () => sse([{ name: 'x' }])), stop = new AbortController()
  await assert.rejects(run(slow.url, [T('x', () => { setImmediate(() => stop.abort()); return new Promise(() => {}) })], { signal: stop.signal }), /멈췄/)
  await pause(50)
})

test('하겠다고만 하고 끝내면 세 번까지 되돌려 시킨다. 일을 했거나 묻는 말이면 그대로 끝낸다', async t => {
  let turns: Block[][] = [], got: Message[][] = []
  const s = await serving(t, (_, m: Said) => { got.push(m.messages); return sse(turns.shift()!) })
  const say = (text: string): Block[] => [{ text }], use = (name: string): Block[] => [{ name }]
  const go = async (L: Block[][], { tools = [T('make'), T('look')], ...more }: Partial<Talk> & { tools?: LocalTool[] } = {}) => { turns = L; got = []; const r = await run(s.url, tools, more); return { ...r, calls: got.length } }
  const pushed = (i: number) => { const b = got[i]!.at(-1)!.content[0]!; return b.type === 'text' ? b.text : '' }

  let r = await go([say('만들어 볼게요.'), use('make'), say('만들었어요.')])
  assert.deepEqual([r.out, r.notes, r.calls], [['만들었어요.'], ['만들어 볼게요.'], 3])
  assert.match(pushed(1), /아직 아무 일도/)
  r = await go([use('look'), say('이제 만들게요.'), use('make'), say('끝.')])
  assert.deepEqual(r.out, ['끝.'], '둘러보기만 한 것은 일이 아니다')
  r = await go([use('make'), say('10분 뒤에 알려 드릴게요.')])
  assert.deepEqual([r.out, r.calls], [['10분 뒤에 알려 드릴게요.'], 2], '이미 한 일을 또 시키지 않는다')
  r = await go([say('만들게요.'), say('만들고 있어요.'), use('look'), say('읽어야 해요.'), use('make'), say('됐어요.')])
  assert.deepEqual([r.out, r.notes, r.calls], [['됐어요.'], ['만들게요.', '읽어야 해요.'], 6])
  r = await go(Array.from({ length: 6 }, () => say('만들게요.')))
  assert.deepEqual([r.calls, r.out, r.notes], [4, ['만들게요.'], ['만들게요.']], '세 번 넘게 되돌리지 않는다')
  r = await go([say('안녕하세요!')])
  assert.equal(r.calls, 1)

  r = await go([say(LOCKED), use('make'), say('됐어요.')], { tools: [T('make'), T('play')] })
  assert.deepEqual(r.out, ['됐어요.'])
  assert.match(pushed(1), /묻지 않고 네가 tools_open/)
  r = await go([say(LOCKED)])
  assert.equal(r.calls, 1, '열 묶음이 없으면 되돌리지 않는다')

  r = await go([use('look'), say('등이 없어요. 새로 만들까요?'), use('make'), say('됐어요.')])
  assert.deepEqual([r.out, r.notes], [['됐어요.'], []])
  assert.match(pushed(2), /되묻지 말고/)
  r = await go([say('만들까요?'), say('만들까요?')])
  assert.deepEqual([r.calls, r.out, r.notes], [2, ['만들까요?'], []], '정말 물을 일이면 한 번만 되돌리고 묻는다')
  r = await go([say('네, 하나 만들어 드릴까요?')], { text: '등도 만들 수 있어?' })
  assert.deepEqual([r.calls, r.out], [1, ['네, 하나 만들어 드릴까요?']], '시키지 않은 일을 시작하게 하지 않는다')
  r = await go([say('만들어 볼게요.')], { text: '등도 만들 줄 알아?' })
  assert.equal(r.calls, 1)
  r = await go([say('만들어 볼게요.'), use('make'), say('됐어요.')], { text: '등 만들어 줄래?' })
  assert.deepEqual(r.out, ['됐어요.'])

  const no = (text: string, refused?: boolean): ToolResult => ({ content: [{ type: 'text', text }], error: true, ...(refused && { refused }) })
  let n = 0
  r = await go([use('make'), say('다시 만들게요.'), use('make'), say('됐어요.')], { tools: [T('make', async () => (n++ ? ok : no('없는 물건')))] })
  assert.deepEqual(r.out, ['됐어요.'], '실패한 것은 한 일이 아니다')
  assert.match(pushed(2), /거절되어/)
  for (const [refused, calls] of [[true, 2], [false, 3]] as const) {
    r = await go([use('make'), say('다른 것으로 할게요.'), say('못 했어요.')], { tools: [T('make', async () => no('안 됨', refused))] })
    assert.equal(r.calls, calls, '주인이 거절한 일은 다시 시키지 않는다')
  }
  r = await go([use('make'), say('놓을게요.')], { tools: [T('make', async () => { throw new Error('제때 답하지 않음') })] })
  assert.equal(r.calls, 2, '되었는지 모르는 일을 또 시키지 않는다')

  const more = [[], ['색은 빨강']]
  r = await go([say('만들게요.'), use('look'), say('무슨 색으로 할까요?'), say('빨갛게 만들게요.'), use('make'), say('됐어요.')], { more: () => more.shift() ?? [] })
  assert.deepEqual(r.out, ['무슨 색으로 할까요?', '됐어요.'], '더한 말에도 새로 센다')
})

test('도구 묶음: 처음에는 자주 쓰는 것만 보내고, 열거나 도움말을 읽거나 부르면 보인다', async t => {
  const own = studio.filter(x => x.chat !== 'only' && !x.needs).map((x): LocalTool => ({ name: x.name, about: x.about, schema: x.schema, call: async () => ok }))
  const names = (r: ReturnType<typeof shelf>) => r.shown().map(x => x.name), size = (L: LocalTool[]) => JSON.stringify(L.map(x => ({ name: x.name, description: x.about, input_schema: x.schema }))).length
  let r = shelf(own)
  const all = size(own), first = size(r.shown())
  assert.ok(first < 6700 && first < all * .6, `처음 ${first}자, 모두 ${all}자`)
  for (const n of ['look', 'remind', 'land_music', 'land_decorate', 'file_read', OPEN]) assert.ok(names(r).includes(n), n)
  assert.ok(!names(r).includes('model_make'))
  assert.match(r.shown().at(-1)!.about, /model_make/)
  r.use(OPEN, { group: 'home' })
  assert.ok(names(r).includes('room_plan') && !names(r).includes('model_make'))
  assert.equal(r.use('help', { topic: 'garment' }), '')
  assert.ok(names(r).includes('garment_make'))
  assert.match(shelf(own).use('help', { topic: 'object' }), /모두 읽는다/)
  r.use('model_make', {})
  assert.ok(names(r).includes('script_test'))
  for (const group of Object.keys(GROUPS)) r.use(OPEN, { group })
  assert.deepEqual(names(r).toSorted(), own.map(x => x.name).toSorted(), '다 열면 여는 도구는 사라진다')
  r = shelf(own, [{ role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'farm_do', input: {} }] }])
  assert.ok(names(r).includes('farm_do'), '이어 하는 대화')
  assert.ok((await r.find(OPEN)!.call({ group: 'x' })).error)
  assert.equal(shelf([T('a')]).find(OPEN), undefined)

  const sent: string[][] = [], turns: Block[][] = [[{ name: OPEN, input: { group: 'motion' } }], [{ name: 'motion_make' }], [{ text: '끝' }]]
  const s = await serving(t, (_, m: Said) => { sent.push(m.tools.map(x => x.name)); return sse(turns[sent.length - 1]!) })
  assert.deepEqual((await run(s.url, own, { text: '춤' })).out, ['끝'])
  assert.deepEqual(sent.map(l => l.includes('motion_make')), [false, true, true])
})

// ---------- 주인의 MCP 서버 ----------
const webMcp = (_: string, m: any, h: http.IncomingHttpHeaders) => {
  const answer = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result })
  if (m.method === 'initialize') return answer({})
  if (m.method === 'tools/list') return `event: message\ndata: ${JSON.stringify(answer({ tools: [{ name: 'hi', inputSchema: { type: 'object' } }] }))}\n\n`
  if (m.method === 'tools/call') return answer({ content: [{ type: 'text', text: h['x-key'] }] })
  return {}
}
const web = (url: string) => ({ type: 'http', url, headers: { 'X-Key': '${K:-v1}' } })

test('MCP: 주소로 부르는 것도 쓰고, 연결하지 못한 것은 상태만 알린다. 게임의 열쇠는 주지 않는다', async t => {
  const s = await serving(t, webMcp), dir = temp(), file = path.join(dir, 'server.mjs')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(file, `import readline from 'node:readline'; readline.createInterface({ input: process.stdin }).on('line', l => { const m = JSON.parse(l); if (m.id) console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method === 'tools/list' ? { tools: [{ name: 'env' }] } : { content: [{ type: 'text', text: JSON.stringify([process.env.TESSERA_KEY, process.env.K]) }] } })) })`)
  const env = safeEnv({ PATH: process.env.PATH, TESSERA_KEY: '비밀', TESSERA_TOOLS_TOKEN: '비밀', K: 'v2' })
  const box = await openServers({ web: web(s.url), own: { command: process.execPath, args: [file] }, none: { command: '/없는/것' }, old: { type: 'sse', url: s.url } }, { env, cwd: dir, signal: new AbortController().signal })
  t.after(box.close)
  const call = async (name: string) => box.tools.find(x => x.name === name)!.call({})
  assert.deepEqual(await call('mcp__web__hi'), { content: [{ type: 'text', text: 'v2' }] })
  assert.deepEqual(await call('mcp__own__env'), { content: [{ type: 'text', text: '[null,"v2"]' }] })
  assert.deepEqual(box.links.map(x => [x.name, x.state]).toSorted(), [['none', 'off'], ['old', 'off'], ['own', 'on'], ['web', 'on']])
})

// ---------- 엔진 ----------
async function desk(t: TestContext, speak: (m: Said) => unknown) {
  const s = await serving(t, ollama(speak)), dir = temp(), cwd = temp()
  t.after(() => { for (const d of [dir, cwd]) fs.rmSync(d, { recursive: true, force: true }) })
  const engine = local('ollama', { dir, options: { url: s.url, model: 'qwen:1' } }), log = { steps: [] as string[], notes: [] as string[], used: 0, max: 0, asked: [] as unknown[], links: [] as Link[] }
  const on: Events = {
    step(x) { log.steps.push(x) }, note(x) { log.notes.push(x) }, usage(u) { log.used += u.input + u.output; log.max = u.context?.max ?? 0 }, links(l) { log.links = l },
    async approve(a) { log.asked.push(a); return { ok: false, why: '거절함' } },
  }
  const job = (more: Partial<Job> = {}): Job => ({ text: '둘러봐', system: '비서다', cwd, mode: 'work', signal: new AbortController().signal, onMore() {}, tools: { list: () => [{ name: 'look', about: '', schema: { type: 'object' }, doing: '둘러보는 중' }], call: async () => ok, mcp() { throw new Error() } }, ...more })
  return { s, dir, cwd, engine, log, on, job, said: () => s.got.findLast(g => g.url === '/v1/messages')!.body as Said }
}

test('엔진: 하는 일과 쓴 양을 알리고, 속사정은 빼며, 기록은 주인만 읽게 남긴다', async t => {
  const d = await desk(t, m => sse(m.messages.at(-1)!.content[0]!.type === 'tool_result' ? [{ text: '<think>음</think>다 봤어요.' }] : [{ think: '음' }, { text: '둘러볼게요. look_around를 쓸게요.' }, { name: 'look' }]))
  fs.writeFileSync(path.join(d.cwd, 'CLAUDE.md'), '반말로 한다')
  const r = await d.engine.run(d.job({ reach: { files: true, search: false, fetch: false, links: { use: [], off: [] } } }), d.on)
  assert.equal(r.text, '다 봤어요.')
  assert.deepEqual([d.log.steps, d.log.notes, d.log.used, d.log.max], [['모델을 준비하고 있어요', '생각하고 있어요', '둘러보는 중', ], ['둘러볼게요.'], 1418, 64_000])
  assert.match(d.said().system, /비서다[^]*웹 검색[^]*반말로 한다/)
  const file = path.join(d.dir, r.session + '.json')
  ownerOnly(fs.statSync(file).mode)
  await d.engine.forget!(r.session!)
  assert.ok(!fs.existsSync(file))
  await d.engine.run(d.job({ session: r.session }), d.on)
  assert.match(JSON.stringify(d.s.got.filter(g => g.url === '/v1/messages')[2]!.body.messages[0]), /앞의 대화 기록이 없어/)
  assert.match((await d.engine.run(d.job({ session: '../x' }), d.on)).error!, /올바르지 않은 대화/)
  await d.engine.run(d.job({ session: r.session, system: '고친 지시' }), d.on)
  assert.ok(d.said().system.startsWith('고친 지시\n\n' + d.engine.adds!().slice(0, 5)) && !d.said().system.includes('비서다'), '이어 하는 대화에서도 지시를 새로 읽는다')
})

test('엔진: 주인이 연결한 도구는 부를 때마다 묻는다. 채팅에서는 주지 않고 지시도 더하지 않는다', async t => {
  const d = await desk(t, m => sse(m.messages.at(-1)!.content[0]!.type === 'tool_result' ? [{ text: '끝' }] : [{ name: 'mcp__web__hi', input: { a: 1 } }]))
  const mcp = await serving(t, webMcp), servers = { web: web(mcp.url) }
  await d.engine.run(d.job({ servers }), d.on)
  assert.deepEqual([d.log.links, d.log.asked], [[{ name: 'web', state: 'on' }], [{ tool: 'mcp__web__hi', input: { a: 1 } }]])
  assert.match(JSON.stringify(d.said().messages), /거절함/)
  assert.ok(!mcp.got.some(g => g.body.method === 'tools/call'))
  const n = mcp.got.length
  await d.engine.run(d.job({ servers, mode: 'chat' }), d.on)
  assert.deepEqual([mcp.got.length, d.said().tools.map(x => x.name), d.said().system], [n, ['look'], '비서다'])
  assert.match(JSON.stringify(d.said().messages), /없는 도구/)
})

test('기록에 그림은 남기지 않는다', t => {
  const dir = temp(), talks = openTalks(dir)
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  talks.save('a', [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'zzz' } }] }] }])
  assert.match(JSON.stringify(talks.read('a')), /전에 본 그림/)
  assert.doesNotMatch(JSON.stringify(talks.read('a')), /zzz/)
  assert.equal(talks.read('b'), null)
})
