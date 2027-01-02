// 비서의 도구와 승인 문. 가짜 서버를 쓴다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { openBridge } from '../core/bridge.ts'
import { openToolbox, type ToolJob } from '../core/toolbox.ts'
import type { ToolResult } from '../engines/types.ts'
import { openFiles, type Asked, type Power } from '../files.ts'
import { openAsks } from '../policy/asks.ts'
import { openApprovals } from '../policy/approvals.ts'
import { BASIC, covers, levelFor, openAccess, type Access } from '../policy/access.ts'
import { foreignKind, PRE, strays } from '../policy/foreign.ts'
import { openGate, plainly } from '../policy/gate.ts'
import { readRules } from '../policy/read-rules.ts'
import { ruleOf, type Permissions } from '../policy/rules.ts'
import { ServerError, type Question, type Reply, type TalkServer } from '../protocol/server.ts'
import { makeAccessory, makeImage, makeModel, makeMotion } from '../craft/craft.mjs'
import { ACTS } from '../tools/act.ts'
import { POINTS } from '../tools/wear.ts'
import { HUD_POINTS } from '../tools/hud.ts'
import { BODY_PARTS, bodyPart, GROUPS, HELP, SCRIPT_TOPICS, scriptPart } from '../tools/crafthelp.mjs'
import { speak, tools } from '../tools/index.ts'
import { connect } from './mcp-client.ts'
import type { Lang } from '../words.ts'
import { OUTSIDE, ownerOnly, tempDir } from './fake-program.ts'

const KEY = 'tagent_' + 'a'.repeat(48)
type Decide = boolean | null | 'later'

async function room(t: TestContext, more: Partial<ToolJob> = {}) {
  const dir = tempDir('tools'), cwd = path.join(dir, 'work'), yard = path.join(dir, 'yard')
  for (const d of [cwd, yard]) fs.mkdirSync(d)
  const w = {
    dir, cwd, yard, made: [] as { do: string; args: any }[], asked: [] as Question[], files: [] as { kind: string; name: string; bytes: Buffer; more: unknown }[], logs: [] as unknown[][],
    replies: {} as Record<string, Reply | Error>, decide: true as Decide, can: [] as Power[], ask: [] as Asked[], flat: false, autoRun: false, permissions: undefined as Permissions | undefined, broken: false, lastId: '',
    access: { level: 'custom', files: 'allow', search: 'ask', fetch: 'ask', links: { Slack: { read: 'ask', write: 'ask' } } } as Access,
  }
  const approvals = openApprovals()
  let n = 0
  const server: TalkServer = {
    async make(does, args) {
      if (does === 'land_read' && (args as { edits?: unknown }).edits) return { ok: true } // land_shape가 묻기 전에 하는 검사
      if (does === 'choices' && (args as { topic?: string }).topic === 'try') return {} as never // 묻기 전에 될 일인지만 본다. 바꾸는 것은 없다
      if (does !== 'object_read' || (args as { item?: string }).item === undefined) w.made.push({ do: does, args: JSON.parse(JSON.stringify(args)) })
      const r = w.replies[does]
      if (r instanceof Error) throw r
      return r ?? { ok: true, do: does }
    },
    async upload(kind, bytes, name, more) { w.files.push({ kind, name, bytes: Buffer.from(bytes), more }); return kind === 'last' ? { last: 'l1' } : { item: 'i1' } },
    async asset() { throw new Error('없음') },
    async ask(q) {
      w.asked.push(q)
      if (w.decide === null) return { id: null }
      const id = w.lastId = `q${++n}`, ok = w.decide
      if (ok !== 'later') setImmediate(() => approvals.answer({ id, ok, why: ok ? '승인함' : '거절함' }))
      return { id }
    },
  }
  const powers = () => ({ folders: [{ path: yard, can: w.can, ask: w.ask, flat: w.flat, autoRun: w.autoRun }], blocks: [] }), bridge = await openBridge()
  // 대시보드에서 묻는 것. local을 붙여 asked에 함께 모은다
  const asks = openAsks(), seen = new Set<string>()
  asks.serve(true)
  asks.watch(() => { for (const q of asks.list()) if (!seen.has(q.id)) { seen.add(q.id); w.asked.push({ tool: q.tool, detail: q.detail, local: true }); const ok = w.decide; if (ok !== 'later') setImmediate(() => asks.answer(q.id, ok)) } })
  const gate = openGate({ approvals, asks, cwd, access: () => w.access, connections: () => ['Slack'], permissions() { if (w.broken) throw new Error('깨짐'); return w.permissions }, powers })
  const box = openToolbox({ talk: 't1', server, gate, bridge, powers, access: () => w.access, files: openFiles({ powers, trash: path.join(dir, 'trash') }), cwd, reads: () => readRules(w.permissions), log: (...a) => { w.logs.push(a) } })
  const job: ToolJob = { mode: 'work', signal: new AbortController().signal, images: true, files: true, ...more }
  box.begin(job)
  t.after(async () => { box.close(); await bridge.close() })
  const read = (r: ToolResult) => { const c = r.content[0]!; assert.equal(c.type, 'text'); return c.type === 'text' ? c.text : '' }
  /** 부르고 답의 글을 본다 */
  const say = async (name: string, input: unknown = {}) => read(await box.tools.call(name, input))
  const did = (name: string) => w.made.filter(m => m.do === name).map(m => m.args)
  return Object.assign(w, { box, gate, asks, approvals, server, job, say, did, read })
}

// ---------- 목록 ----------
test('도구 목록은 대화마다 읽히므로 짧다. 자세한 것은 help에 있다', () => {
  const list = tools.filter(t => t.chat !== 'only' && !t.needs && !t.bare && !t.pet && !t.seat), topics = [...Object.keys(HELP), ...SCRIPT_TOPICS]
  for (const t of tools.filter(t => t.chat !== 'only')) assert.ok(t.about.length <= 130, `${t.name} ${t.about.length}자. 자세한 것은 help로 옮긴다`)
  const size = JSON.stringify(list.map(t => ({ name: t.name, description: t.about, inputSchema: t.schema }))).length
  assert.ok(size < 16700, `도구 목록 ${size}자`)
  for (const t of tools) for (const m of JSON.stringify([t.about, t.schema]).matchAll(/help의 ([a-z_]+(?:, [a-z_]+)*)/g)) for (const k of m[1]!.split(', ')) assert.ok(topics.includes(k), `${t.name}이 없는 주제 ${k}를 가리킨다`)
  for (const k of POINTS) assert.match(HELP.wear!, new RegExp(`\\b${k}\\b`), k)
  for (const k of HUD_POINTS) assert.match(HELP.hud!, new RegExp(`\\b${k}\\b`), k)
  for (const k of ACTS.filter(k => !['stop', 'stand'].includes(k))) assert.match(HELP.act!, new RegExp(`\\b${k}\\b`), k)
})

test('도구마다 이름이 하나이고, 묻는 도구에는 미리 승인할 이름이 있고, 묶음은 있는 도구만 가리킨다', () => {
  const names = tools.map(t => t.name)
  assert.equal(new Set(names).size, names.length)
  assert.deepEqual(fs.readdirSync(new URL('../tools/', import.meta.url)).filter(f => f.endsWith('.ts')).map(f => f.slice(0, -3)).filter(f => !['index', 'tool', 'mcp', 'seen', 'choices', 'atelier', 'workdir', 'picture'].includes(f)).toSorted(), names.toSorted(), '만든 파일을 index.ts에 적지 않았다')
  for (const x of ['say', 'place', 'renew', 'texture_save', 'file_upload', 'items_delete', 'room_furnish', 'land_decorate', 'land_shape', 'land_return', 'land_music', 'object_edit', 'farm_do', 'screenshot', 'object_download']) assert.equal(tools.find(t => t.name === x)?.rule, 'ask', x)
  const ALWAYS = ['perms_set', 'market', 'seat_save'] // 미리 승인할 수 없고 언제나 묻는다
  for (const k of ALWAYS) assert.ok(!PRE.includes(k), k)
  for (const t of tools.filter(t => t.rule === 'ask' && !t.local && !ALWAYS.includes(t.name))) assert.ok(PRE.includes(t.name), `${t.name}을 PRE에 적지 않았다`)
  assert.deepEqual(tools.filter(t => t.local).map(t => t.name).toSorted(), ['file_delete', 'file_edit', 'file_list', 'file_read', 'file_run', 'file_upload', 'file_write', 'object_download'])
  assert.ok(!PRE.some(k => /^file_|^Web/.test(k)), '이 컴퓨터와 웹의 일은 게임에서 미리 승인할 수 없다')
  for (const g of Object.values(GROUPS)) for (const x of g.tools) assert.ok(names.includes(x), x)
  // model_finish처럼 딸린 주제만 읽어도 그 묶음의 도구가 열려야 한다
  for (const g of Object.values(GROUPS)) for (const t of [...Object.keys(HELP), ...SCRIPT_TOPICS]) if (t.includes('_') && g.topics.includes(t.split('_')[0]!) && !g.topics.includes(t)) assert.ok(Object.values(GROUPS).some(o => o !== g && o.topics.includes(t)), `${t}를 여는 묶음이 없습니다`)
  assert.equal(speak(tools.find(t => t.name === 'model_make')!, { name: ' 벽 ' }), '‘벽’ 모양을 만들고 있어요')
})

test('만들기는 잘못 적은 것을 말없이 다른 것으로 바꾸지 않고 까닭을 알린다', () => {
  for (const [f, re] of [
    [() => makeImage({ background: '#000', layers: [] }), /background/], [() => makeImage({ layers: [{ shape: 'rect', color: 'red' }] }), /0번 층의 color/],
    [() => makeModel({ shapes: [{ shape: 'cylinder', size: [1, 1, 1] }] }), /r, h/], [() => makeModel({ shapes: [{ shape: 'box', material: 'gold' }] }), /mat에/],
    [() => makeModel({ shapes: [{ shape: 'box', repeat: { count: 300, step: [1, 0, 0] } }] }), /200까지/],
    [() => makeAccessory({ kind: 'accessory', type: 'ring', shapes: [{ shape: 'sphere', gradient: ['#ff0000', '#00ff00'] }] }), /gradient를 쓸 수 없습니다/],
    [() => makeAccessory({ kind: 'accessory', type: 'ring', shapes: [{ shape: 'sphere', mat: 'gem' }], materials: { gem: { transmission: 1 } } }), /transmission를 쓸 수 없습니다/],
  ] as const) assert.throws(f, re)
  const px = (l: object) => () => makeImage({ layers: [l] }), box = (s: object) => () => makeModel({ shapes: [{ shape: 'box', ...s }] })
  for (const [f, re] of [
    [px({ shape: 'rect', color: '#ff0000', x: .1, y: .1, w: .2, h: .2 }), /0번 층: 'x' 항목은 없습니다/], [px({ shape: 'rect', color: '#ff0000', box: [.2, .2] }), /box: -10~10의 수 4개/], [px({ shape: 'dots', color: '#ff0000', repeat: 4 }), /repeat/], [px({ shape: 'dots', count: 4 }), /color를/],
    [() => makeImage({ size: 300, layers: [] }), /size는/], [() => makeImage({ bg: '#ffffff', layers: [] }), /'bg'/],
    [box({ color: '#ff0000' }), /'color' 항목은 없습니다/], [box({ size: 2 }), /size: 0.0002~200의 수 3개/], [box({ at: [0, 3] }), /at: -100~100의 수 3개/], [box({ solid: 'true' }), /solid: true나 false/], [box({ mirror: 'xz' }), /mirror/], [box({ repeat: { n: 5 } }), /'n' 항목은 없습니다/], [box({ rot: 45 }), /rot/], [box({ size: [300, 1, 1] }), /size/],
    [() => makeMotion({ kind: 'dance', keys: [{ t: 0 }, { t: 1 }] }), /kind/], [() => makeMotion({ times: 3, keys: [{ t: 0 }, { t: 1 }] }), /'times'/], [() => makeMotion({ keys: [{ t: 0 }, { t: 46 }] }), /t: 0~45/], [() => makeMotion({ keys: [{ t: 0, kneeL: 200 }, { t: 1 }] }), /kneeL: 0~150/],
  ] as const) assert.throws(f, re)
  // 점이 모서리에만 있던 상자도 뼈마디마다 휜다
  const flag = { size: [1, .6, .02] }, bend = { path: [0, .25, .5, .75, 1].map(x => [x - .5, 0, 0]), keys: [{ t: 0, rot: Array(4).fill([0, 0, 0]) }, { t: 1, rot: Array(4).fill([0, 20, 0]) }, { t: 2, rot: Array(4).fill([0, 0, 0]) }] }
  assert.equal(box(flag)().tris, 12); assert.ok(box({ ...flag, bend })().tris > 60)
  makeImage({ background: 'none', layers: [{ shape: 'rect', box: [0, 0, 1, 1], color: '#cccccc' }] })
})

test('도움말은 두 단계다: 주제마다 짧고, body_read는 고른 묶음만 준다', () => {
  for (const [k, v] of Object.entries(HELP)) {
    assert.ok(v.length < 3000, `${k} ${v.length}자. 길면 자세한 주제로 나눈다`)
    const i = k.lastIndexOf('_')
    if (i > 0) assert.ok(HELP[k.slice(0, i)]!.includes(k), `${k}를 기본 주제가 알려 준다`)
  }
  const X = { events: ['start'], help: { 문법: 1, '새 항목': 1, 점수: 1, 가게: 1, '여럿이 앉기': 1 } }, got = { functions: [], text: [] }
  assert.deepEqual(Object.keys(scriptPart(X, 'script').help as object), ['문법', '새 항목'])
  assert.deepEqual(scriptPart(X, 'script_game'), { 점수: 1 })
  assert.equal(scriptPart(got, 'script'), got, 'find로 찾은 답')
  const some = scriptPart({ help: { 문법: 1, 걷기: 1, 신호: 1 } }, 'script') as { help: object; more: string }
  assert.deepEqual(some.help, { 문법: 1 }, '가끔 쓰는 것은 따로 읽는다')
  for (const x of [...SCRIPT_TOPICS.slice(1), 'walkTo', 'signal', 'setFinish', 'setParticles']) assert.ok(some.more.includes(x), `${x}가 있다는 것을 script에서 알린다`)
  const told = Object.values(HELP).join('\n') + ['work', 'pet', 'seat'].map(k => fs.readFileSync(new URL(`../prompts/${k}.md`, import.meta.url), 'utf8')).join('\n')
  for (const t of tools) if (t.chat !== 'only' && !t.bare) assert.match(told, new RegExp(`(?<![a-z_])${t.name}(?![a-z_])`), `${t.name}을 언제 쓰는지 도움말이나 지시에 적지 않았다`)
  const sim = { help: { 문법: 1, '마을 주민': 1, '공용 텃밭': 1, 가게: 1 } }
  assert.deepEqual([scriptPart(sim, 'script').help, scriptPart(sim, 'script_sim'), scriptPart(sim, 'script_shop')], [{ 문법: 1 }, { '마을 주민': 1, '공용 텃밭': 1 }, { 가게: 1 }], '관리자가 맡은 심의 것은 따로 읽는다')
  for (const p of BODY_PARTS) assert.ok(bodyPart({ units: 'm', skeleton: 1, fingers: 1, garment: 1, costume: 1, gear: 1, skin: 1, hat: 1, ornament: 1, hair: 1, shoes: 1, accessory: 1, avatar: 1, foot: 1 }, p)![p], p)
})

// ---------- 승인 ----------
test('묻는 일은 승인해야만 한다. 거절하면 서버에 닿지 않고 까닭을 알린다', async t => {
  const w = await room(t)
  assert.match(await w.say('say', { text: '안녕' }), /"do":"say"/)
  assert.deepEqual([w.asked[0]!.tool, w.asked[0]!.kind], ['말하기', 'say'])
  assert.match(w.asked[0]!.detail, /모든 사람이 듣습니다[^]*안녕/)
  w.decide = false
  assert.match(await w.say('say', { text: '또' }), /^거절함\. 주인이 허락하지 않았습니다/)
  assert.deepEqual(w.did('say'), [{ text: '안녕' }])
  await w.say('look')
  assert.equal(w.asked.length, 2, '둘러보는 것은 묻지 않는다')
})

test('애매하면 하지 않는다: 답이 이상하거나, 물을 수 없거나, 설정을 읽지 못하거나, 다 보일 수 없을 때', async t => {
  const w = await room(t), place = { item: 'i1' }
  w.decide = null
  assert.match(await w.say('place', place), /올바르지 않습니다/, '휴지통이 아닌데 물을 것이 없다고 하면 거절')
  w.decide = true
  const ask = w.server.ask
  w.server.ask = async () => { throw new Error('끊김') }
  assert.match(await w.say('place', place), /승인을 물을 수 없습니다: 끊김/)
  w.server.ask = async () => ({}) as { id: string }
  assert.match(await w.say('place', place), /올바르지 않습니다/)
  w.server.ask = async () => { setImmediate(() => w.approvals.answer({ id: 'x', ok: 'yes' as unknown as boolean })); return { id: 'x' } }
  assert.match(await w.say('place', place), /허락하지 않았습니다/)
  w.server.ask = ask
  assert.match(await w.say('object_edit', { object: 'o1', set: {} }), /object_read로 먼저/)
  w.broken = true
  assert.match(await w.say('look'), /settings\.json을 읽을 수 없어/)
  w.broken = false
  assert.match(await w.say('land_shape', { edits: [{ x: 'x'.repeat(5000) }] }), /너무 길어/)
  assert.deepEqual(w.made.filter(x => x.do !== 'object_read'), []) // 읽기만 했다
})

test('승인을 기다리다 일이 끝나면 나중에 승인해도 하지 않는다. 먼저 온 답은 쓴다', async t => {
  const halt = new AbortController(), w = await room(t, { signal: halt.signal })
  w.decide = 'later'
  const a = w.say('place', { item: 'i1' })
  while (!w.approvals.asking('t1')) await pause(1)
  halt.abort()
  assert.match(await a, /일이 끝남/)
  w.approvals.answer({ id: w.lastId, ok: true })
  assert.equal(await w.say('look'), '끝난 일입니다')
  w.box.begin({ ...w.job, signal: new AbortController().signal })
  const b = w.say('place', { item: 'i2' })
  while (!w.approvals.asking('t1')) await pause(1)
  w.box.end() // 다음 일을 시작해도 앞의 일에서 부른 것은 하지 않는다
  w.box.begin({ ...w.job, signal: new AbortController().signal })
  w.approvals.answer({ id: w.lastId, ok: true })
  assert.equal(await b, '끝난 일입니다')
  assert.deepEqual(w.made, [])
  w.approvals.answer({ id: '먼저', ok: true })
  assert.equal((await w.approvals.wait('먼저', 't1', new AbortController().signal)).ok, true)
})

test('놀이는 묻지 않지만, 밭에 물 주기는 farm_do처럼 승인받는다', async t => {
  const w = await room(t), water = { game: 'angle', do: 'water' }
  await w.say('farm_do', { do: 'water_all' })
  assert.deepEqual([w.asked.length, w.did('play').at(-1), w.did('farm_do').length], [1, water, 0], '모두 물 주기도 승인받고 서버의 놀이가 한다')
  w.asked.length = 0; w.made.length = 0
  for (const input of [{ game: 'angle', do: 'start' }, { game: 'hunt', do: 'start' }]) await w.say('play', input)
  assert.equal(w.asked.length, 0)
  assert.equal(w.made.length, 2)
  await w.say('play', water)
  assert.equal(w.asked.length, 1)
  assert.equal(w.asked[0]!.kind, 'farm_do', '텃밭 돌보기를 미리 승인했으면 서버가 묻지 않는다')
  assert.match(w.asked[0]!.detail, /밭을 모두 돌며 물을/)
  assert.equal(w.did('play').length, 3, '승인받은 뒤에 한다')
  w.decide = false
  assert.match(await w.say('play', water), /허락하지 않았습니다/)
  assert.equal(w.did('play').length, 3, '거절하면 하지 않는다')
})

test('settings.json이 도구의 허락을 바꾼다. 애매한 규칙은 좁게 읽는다', async t => {
  const P = { allow: ['mcp__a__x', 'mcp__a__v(k:1)', 'mcp__c__*'], ask: ['mcp__a__y', 'mcp__c__z(k:1)'], deny: ['mcp__b', 'Bash'] }
  for (const [tool, r] of [['mcp__a__x', 'allow'], ['mcp__a__y', 'ask'], ['mcp__a__v', undefined], ['mcp__b__x', 'deny'], ['mcp__bb__x', undefined], ['mcp__c__q', 'allow'], ['mcp__c__z', 'ask'], ['Bash', 'deny']] as const) assert.equal(ruleOf(P, tool), r, tool)
  const w = await room(t)
  w.permissions = { ask: ['mcp__studio__move'], deny: ['mcp__studio__play'], allow: ['mcp__studio__say'] }
  await w.say('move', { placed: 'p' })
  assert.equal(w.asked.length, 1)
  assert.equal(w.asked[0]!.kind, undefined, '미리 승인할 이름이 없으면 언제나 묻는다')
  assert.match(await w.say('play', { game: 'hunt', do: 'b' }), /막아 둔/)
  await w.say('say', { text: 'x' })
  assert.equal(w.asked.length, 1)
  w.can = ['run']
  w.permissions = { allow: ['mcp__studio'] }
  await w.say('file_run', { dir: w.yard, command: 'true' })
  assert.equal(w.asked.length, 2, '명령은 allow에 적어도 묻는다')
})

test('휴지통: 승인 글은 서버가 쓰고, 옮길 것이 없으면 묻지 않고 서버가 까닭을 알린다', async t => {
  const w = await room(t)
  await w.say('items_delete', { items: ['a', 'b'] })
  assert.deepEqual([w.asked[0]!.detail, w.asked[0]!.items], ['', ['a', 'b']])
  w.decide = null
  w.replies.items_delete = new ServerError(400, '내가 만든 것이 아닙니다')
  assert.equal(await w.say('items_delete', { items: ['c'] }), '내가 만든 것이 아닙니다')
})

test('권한과 장터: 언제나 묻고 승인 글은 서버가 쓴다. 보기만 묻지 않고, settings.json의 allow로도 건너뛰지 못한다', async t => {
  const w = await room(t), set = [{ item: 'a', inside: '의자', next: { mod: false } }]
  await w.say('perms_set', { set })
  assert.deepEqual([w.asked[0]!.detail, w.asked[0]!.items, w.asked[0]!.kind], ['', { set }, 'perms_set'])
  assert.deepEqual(w.did('perms_set'), [{ set }], '물은 것과 똑같은 입력을 보낸다')
  await w.say('market', { do: 'list' })
  assert.equal(w.asked.length, 1)
  w.permissions = { allow: ['mcp__studio__market'] }
  w.decide = false
  for (const input of [{ do: 'sell', item: 'a', price: 10 }, { do: 'price', listing: 'l', price: 5 }, { do: 'stop', listing: 'l' }]) {
    await w.say('market', input)
    assert.deepEqual([w.asked.at(-1)!.items, w.asked.at(-1)!.kind], [input, 'market'])
  }
  assert.equal(w.asked.length, 4)
  assert.equal(w.did('market').length, 1, '거절하면 서버에 닿지 않는다')
})

test('인벤토리의 상자: item으로 안에 든 것만 고치고, 승인 화면에 이름이 보인다', async t => {
  const w = await room(t), set = { contents: [{ do: 'remove', name: '컵' }] }
  w.replies.object_read = { item: 'i1', name: '소풍 상자' }
  await w.say('object_edit', { item: 'i1', set })
  assert.match(w.asked[0]!.detail, /인벤토리에 있는 내 물건 '소풍 상자'[^]*"컵"/)
  assert.deepEqual(w.asked[0]!.names, [{ shown: "'소풍 상자'", item: 'i1' }])
  assert.deepEqual(w.did('object_edit'), [{ item: 'i1', set }])
  assert.match(await w.say('object_edit', { item: 'i1', object: 'o1', set }), /가운데 하나만/)
  assert.match(await w.say('object_edit', { set }), /가운데 하나만/)
})

test('땅의 에셋: 승인 글은 서버가 쓰고, 목록에서 본 주인의 것만 바로 고칠 수 있다', async t => {
  const w = await room(t)
  await w.say('land_return', { objects: ['a', 'b'] })
  assert.deepEqual([w.asked[0]!.detail, w.asked[0]!.items, w.asked[0]!.kind], ['', ['a', 'b'], 'land_return'])
  w.decide = false
  await w.say('land_return', { objects: ['a'] })
  assert.equal(w.did('land_return').length, 1, '거절하면 서버에 닿지 않는다')
  w.decide = true
  w.replies.land_assets = { assets: [{ object: 'm', name: '의자', owner: 'mine', x: 1, z: 2 }, { object: 'o', name: '남의 상자', owner: 'someone-1', x: 3, z: 4 }] }
  await w.say('land_assets', { owner: 'mine' })
  assert.deepEqual(w.did('land_assets'), [{ owner: 'mine' }])
  await w.say('object_edit', { object: 'm', set: { name: '새 의자' } })
  assert.match(w.asked.at(-1)!.detail, /'의자'\(x 1, z 2\)/)
  assert.match(await w.say('object_edit', { object: 'o', set: { name: '내 것' } }), /모르는 물건/)
})

test('에이전트에 내장된 도구: 폴더 밖과 비밀은 묻지 않고 거절하고, 나머지는 주인에게 묻는다', async t => {
  const w = await room(t), to = { talk: 't1', mode: 'work' as const, server: w.server, signal: w.job.signal }, ask = (tool: string, input: unknown, more = {}) => w.gate.foreign({ tool, input }, { ...to, ...more })
  assert.match((await ask('Read', { file_path: OUTSIDE })).why!, /일하는 폴더 안/)
  assert.match((await ask('mcp__studio__say', { text: 'x' })).why!, /바로 부르세요/)
  assert.match((await ask('WebFetch', {}, { mode: 'chat' })).why!, /채팅에서는/)
  w.permissions = { deny: ['Bash'] }
  assert.match((await ask('Bash', { command: 'ls' })).why!, /막아 둔/)
  assert.equal(w.asked.length, 0)
  w.permissions = undefined
  for (const x of ['Bash', 'Write', 'Agent', 'mcp__claude_ai_Gmail__get_thread', 'mcp__모름__x']) assert.match((await ask(x, {})).why!, /허락하지 않은 도구/, x)
  assert.equal(w.asked.length, 0)
  assert.deepEqual(await ask('mcp__claude_ai_Slack__slack_send_message', { message: '안녕' }), { ok: true })
  assert.deepEqual([w.asked[0]!.kind, w.asked[0]!.local], [undefined, true], '미리 승인할 이름을 보내지 않는다')
  w.access.links.Slack = { read: 'allow', write: 'off' }
  w.permissions = { ask: ['mcp__claude_ai_Slack__slack_read_channel(channel_id:D*)'] }
  assert.deepEqual(await ask('mcp__claude_ai_Slack__slack_read_channel', {}), { ok: true })
  assert.match((await ask('mcp__claude_ai_Slack__slack_send_message', {})).why!, /허락하지 않은/)
  w.access = BASIC
  for (const [x, i] of [['WebSearch', {}], ['WebFetch', {}], ['Read', { file_path: 'a.txt' }], ['mcp__claude_ai_Slack__slack_read_channel', {}]] as const) assert.match((await ask(x, i)).why!, /허락하지 않은/, x)
  assert.equal(w.asked.length, 1)
})

test('비밀 값이 든 일은 가려서 묻지 않고 거절한다: 승인 화면에서 본 것과 하는 일이 같다', async t => {
  const w = await room(t), to = { talk: 't1', mode: 'work' as const, server: w.server, signal: w.job.signal }
  w.can = ['run']
  for (const secret of [KEY, '4111 1111 1111 1111', '900101-1234567']) {
    const answers = [
      await w.say('say', { text: `열쇠는 ${secret}` }),
      await w.say('file_run', { dir: w.yard, command: `echo '${secret}'` }),
      (await w.gate.foreign({ tool: 'mcp__claude_ai_Slack__slack_send_message', input: { message: secret } }, to)).why!,
    ]
    for (const why of answers) {
      assert.match(why, /그 값을 빼고 다시 하세요/)
      assert.ok(!why.includes(secret), '까닭에 값을 되풀이하지 않는다')
    }
  }
  assert.deepEqual([w.asked, w.made], [[], []], '묻지도 하지도 않는다')
  await w.say('say', { text: '주문 번호는 1234567890123' })
  assert.deepEqual(w.did('say'), [{ text: '주문 번호는 1234567890123' }], '비밀이 아닌 긴 숫자는 막지 않는다')
})

test('묻지 않고 하는 일도 비밀 값이 들어 있으면 서버로 보내지 않는다', async t => {
  const w = await room(t), spec = { shapes: [{ shape: 'box', size: [1, 1, 1] }] }
  for (const secret of [KEY, '4111 1111 1111 1111', '900101-1234567', 'sk-ant-' + 'a1'.repeat(20)]) {
    for (const [name, input] of [
      ['note_make', { name: '노트', text: `첫 줄\n${secret}` }], ['note_make', { name: secret, text: '글' }],
      ['object_make', { spec: { script: `say("\t${secret}")` } }], ['object_make', { spec: { parts: [{ text: [secret] }] } }], ['object_make', { spec: { [secret]: 1 } }],
      ['script_test', { script: secret }], ['model_make', { name: secret, spec }],
    ] as const) {
      const why = await w.say(name, input)
      assert.match(why, /서버로 보내지 않았습니다/, name)
      assert.ok(!why.includes(secret), '까닭에 값을 되풀이하지 않는다')
    }
  }
  await w.say('object_make', { spec: { card: 4111111111111111 } })
  assert.deepEqual([w.made, w.files, w.asked], [[], [], []])
  const note = { name: '주문', text: '주문 번호 1234567890123\n2026-12-28, 010-1234-5678' }, object = { spec: { at: [0.1234567890123456, -12.5, 1e21], made: 1798430400000, script: 'let a = [4, 1, 1, 1]' } }
  await w.say('note_make', note)
  await w.say('object_make', object)
  assert.deepEqual([w.did('note')[0], w.did('object')[0]], [note, object], '보통 글과 숫자는 그대로 보낸다')
})

test('승인 화면에는 숨은 글자를 드러내고, 하는 일은 그대로다', async t => {
  assert.equal(plainly('a\u202etxt.exe\u200b\u0007'), 'a[U+202E]txt.exe[U+200B][U+0007]')
  assert.equal(plainly('줄\n\t👩\u200d💻 é'), '줄\n\t👩\u200d💻 é', '줄바꿈과 이어 만든 그림 글자는 둔다')
  const w = await room(t), file = path.join(w.yard, 'a.txt')
  w.can = ['write']
  w.ask = ['write']
  await w.say('file_write', { path: file, content: '안\u202e녕' })
  assert.match((w.asked[0] as { detail: string }).detail, /안\[U\+202E\]녕/)
  assert.equal(fs.readFileSync(file, 'utf8'), '안\u202e녕')
})

test('겹친 폴더에서도 막은 경로를 읽지 못한다', () => {
  const dir = tempDir('nest'), cwd = path.join(dir, 'work'), out = path.join(dir, 'out'), inner = path.join(out, 'x'), file = path.join(inner, 'data', 'f.txt')
  for (const d of [cwd, path.dirname(file)]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(file, 'x')
  const { blocks } = readRules({ deny: ['Read(data/**)'] })
  for (const more of [[inner], [out, inner], [inner, out]]) assert.ok(strays(cwd, 'Read', { file_path: file }, more, blocks), more.join())
  if (process.platform === 'win32') for (const f of ['.env::$DATA', '\\\\evil.invalid\\s\\f.txt', '//evil.invalid/s/f.txt']) assert.ok(strays(cwd, 'Read', { file_path: f }), f)
})

test('일하는 폴더 밖과 비밀 파일을 알아본다', t => {
  const dir = tempDir('stray'), cwd = path.join(dir, 'work')
  fs.mkdirSync(path.join(cwd, 'sub'), { recursive: true })
  for (const f of [path.join(dir, 'secret'), path.join(cwd, 'a.txt')]) fs.writeFileSync(f, 'x')
  fs.symlinkSync(path.join(dir, 'secret'), path.join(cwd, 'link'))
  fs.symlinkSync(dir, path.join(cwd, 'up'))
  for (const f of [OUTSIDE, '../secret', path.join(cwd, 'link'), 'up/없는것', path.join(cwd + '2', 'a'), '.env', 'sub/.env.local', 'mcp.json', '.ENV', 'sub/MCP.json', '.Tessera/llm.json']) assert.ok(strays(cwd, 'Read', { file_path: f }), f)
  for (const [tool, input] of [['Grep', { pattern: 'KEY', path: os.homedir() }], ['Grep', { pattern: 'KEY', glob: '../**' }], ['Glob', { pattern: '/Users/**' }], ['Glob', { pattern: 'sub/../../*' }], ['Glob', { pattern: '{a,../*}' }], ['Glob', { pattern: '*', path: '..' }]] as const) assert.ok(strays(cwd, tool, input), JSON.stringify(input))
  for (const [tool, input] of [['Read', { file_path: 'a.txt' }], ['Read', { file_path: path.join(cwd, 'sub/없는것') }], ['Read', { file_path: 'a..b/environment.md' }], ['Grep', { pattern: '../x' }], ['Glob', { pattern: '**/*.glb' }], ['WebFetch', { url: 'https://example.com' }]] as const) assert.ok(!strays(cwd, tool, input), JSON.stringify(input))
})

test('연결의 일: 읽기와 바꾸기를 나누고, 모르거나 겹치는 연결은 이름을 주지 않는다', () => {
  const N = ['Slack', 'Gmail', 'Microsoft 365', '메일', '달력']
  for (const [tool, want] of [['Slack__slack_read_channel', 'read:Slack'], ['Slack__slack_search_public_and_private', 'read:Slack'], ['Slack__slack_send_message', 'write:Slack'], ['Gmail__getThread', 'read:Gmail'], ['Gmail__trash_message', 'write:Gmail'], ['Gmail__get_and_delete', 'write:Gmail'], ['Gmail__suggest', 'write:Gmail'], ['Slack__query', 'write:Slack'], ['Slack__read_and_archive', 'write:Slack'], ['Slack__findAndPurge', 'write:Slack'], ['Slack__list_drop', 'write:Slack'], ['Microsoft_365__list_mail', 'read:Microsoft 365'], ['모름__get_x', undefined], ['____get_x', undefined], ['Notion__get_x', undefined]] as const) assert.equal(foreignKind('mcp__claude_ai_' + tool, N), want, tool)
  assert.equal(foreignKind('mcp__claude_ai_Slack__slack_read_channel', ['Slack', 'Slack']), undefined)
  assert.equal(foreignKind('Bash', N), undefined)
})

// ---------- 도구가 하는 일 ----------
test('만든 모델과 동작을 올리고 그림을 보여 준다. 그림은 모델의 재질로 쓴다', async t => {
  const w = await room(t), { tools: T } = w.box
  const drawn = await T.call('image_draw', { spec: { size: 128, background: '#ff0000' } })
  const told = JSON.parse(w.read(drawn))
  assert.deepEqual([told.image, drawn.content[1]?.type], ['img1', 'image'])
  assert.match(told.image_id, /^[0-9a-f-]{36}$/)
  for (const box of [[.5, .5, -.2, .2], [.5, .5, 0, .2], [.5, .5, .2, 0]]) for (const shape of ['rect', 'ellipse']) assert.match(await w.say('image_draw', { spec: { layers: [{ shape, box, color: '#ff0000' }] } }), /w와 h는 0보다 커야/)
  assert.match(await w.say('texture_save', { image: 'img1', name: ' ' }), /이름을 적으세요/)
  const m = await T.call('model_make', { name: '상자', part: true, spec: { materials: { a: { image: 'img1' } }, shapes: [{ shape: 'box', size: [1, 1, 1], mat: 'a' }] } })
  assert.match(w.read(m), /"item":"i1"/)
  assert.equal(m.content[1]?.type, 'image')
  await w.say('motion_make', { name: '춤', replace: 'm1', spec: { keys: [{ t: 0 }, { t: 1, armL: [90, 90] }] } })
  assert.deepEqual(w.files.map(f => [f.kind, f.name, f.more]), [['model', '상자', { part: true }], ['motion', '춤', { replace: 'm1' }]])
  assert.equal(w.files[0]!.bytes.toString('latin1', 0, 4), 'glTF')
  assert.match(await w.say('model_make', { name: 'x', spec: { shapes: [{ shape: '없는' }] } }), /shape가/)
  assert.match(await w.say('texture_save', { image: 'img9', name: 'x' }), /다시 그리세요/)
  assert.equal(w.asked.length, 0, '없는 그림은 묻지도 않는다')
  await w.say('texture_save', { image: 'img1', name: '빨강' })
  assert.equal(w.files.at(-1)!.kind, 'texture')
})

test('사진 보여 주기: 미리보기는 보여 줄 때 한 번만 올리고, 번호가 아닌 것은 서버에 닿지 않는다', async t => {
  const w = await room(t), id = async (name: string, input: unknown) => JSON.parse(await w.say(name, input)).image_id as string
  const a = await id('image_draw', { spec: { size: 128 } }), b = await id('model_make', { name: '상자', preview: true, spec: { shapes: [{ shape: 'box' }] } })
  assert.notEqual(a, b)
  assert.equal(w.files.length, 0, '만들 때는 올리지 않는다')
  await w.say('photo_show', { images: [{ image_id: a, caption: '전' }, { image_id: b }] })
  assert.deepEqual(w.files.map(f => [f.kind, f.more]), [['picture', { id: a }], ['picture', { id: b }]])
  assert.deepEqual(w.did('photo_show'), [{ images: [{ image_id: a, caption: '전' }, { image_id: b }] }])
  await w.say('photo_save', { image_id: a, name: '상자' })
  assert.equal(w.files.length, 2, '이미 올린 것은 다시 올리지 않는다')
  assert.deepEqual(w.did('photo_save'), [{ image_id: a, name: '상자' }])
  assert.equal(w.asked.length, 0)
  for (const x of ['img1', 'https://example.com/a.png', '/etc/passwd', '../a.png', '']) for (const [tool, input] of [['photo_show', { images: [{ image_id: x }] }], ['photo_save', { image_id: x }]] as const) assert.match(await w.say(tool, input), /image_id만/, x)
  assert.match(await w.say('photo_show', { images: Array(5).fill({ image_id: a }) }), /4개까지/)
  assert.match(await w.say('photo_show', { images: [{ image_id: a, url: 'https://x' }] }), /없는 칸/)
  assert.deepEqual([w.did('photo_show').length, w.did('photo_save').length], [1, 1])
})

test('주인이 붙인 그림 보기: 번호만 받아 그림째 돌려주고, 묻지 않는다', async t => {
  const w = await room(t), image_id = '01234567-89ab-cdef-0123-456789abcdef'
  w.replies.photo_read = { image_id, w: 2, h: 1, from_owner: true, picture: 'AAAA', type: 'image/jpeg' }
  const r = await w.box.tools.call('photo_read', { image_id })
  assert.deepEqual(r.content, [{ type: 'text', text: JSON.stringify({ image_id, w: 2, h: 1, from_owner: true }) }, { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' }])
  assert.deepEqual(w.did('photo_read'), [{ image_id }])
  assert.equal(w.asked.length, 0)
  assert.match(await w.say('photo_read', { image_id: '/etc/passwd' }), /image_id만/)
})

test('틀린 입력은 묻지 않고 돌려보낸다', async t => {
  const w = await room(t)
  for (const [name, input, re] of [['say', {}, /text: 꼭/], ['say', { text: 'a', loud: true }, /loud: 없는 칸/], ['act', { do: '물구나무' }, /쓸 수 있는 것: .*wave/], ['act', { dance: '탱고' }, /dance: line/], ['act', { do: 'dance', who: 'owner' }, /단체 춤에는 who를/], ['renew', { placed: 'p', owned: true }, /owned: 없는 칸/], ['help', { topic: '없음' }, /topic:.*model/], ['없는 도구', {}, /없는 도구/], ['toString', {}, /없는 도구/]] as const) assert.match(await w.say(name, input), re, name)
  assert.deepEqual([w.made, w.asked], [[], []])
})

test('집 꾸미기: 승인 화면에는 서버가 준 목록과 값이 보이고, 본 그대로만 산다', async t => {
  const w = await room(t), items = [{ n: 1, name: '소파', price: 120 }, { n: 2, name: '러그', price: 30 }, { n: 3, name: '내 의자', price: 0, from_inventory: true }]
  w.replies.room_plan = { plan: 'p1', items }
  await w.say('room_plan', { theme: 'cozy' })
  assert.match(await w.say('room_furnish', { plan: '지어낸 것' }), /room_plan을 먼저/)
  assert.equal(w.asked.length, 0)
  // 묻는 사이에 새 목록을 뽑아도 승인받은 것만 산다
  w.decide = 'later'
  const buying = w.say('room_furnish', { plan: 'p1', skip: [2] })
  while (!w.approvals.asking('t1')) await pause(1)
  w.replies.room_plan = { plan: 'p1', items: [{ n: 1, name: '금', price: 9999 }] }
  await w.say('room_plan', { theme: 'gold' })
  w.approvals.answer({ id: w.lastId, ok: true })
  await buying
  assert.match(w.asked[0]!.detail, /가구 2개.*모두 120틸[^]*소파: 120틸\n- 내 의자: 인벤토리의 것/)
  assert.doesNotMatch(w.asked[0]!.detail, /러그/)
  assert.deepEqual(w.did('room_furnish'), [{ plan: 'p1', pick: [0, 2], total: 120 }])
})

test('주인의 물건 고치기: 읽은 것만, 이름을 보여 주고 승인을 받는다', async t => {
  const w = await room(t)
  w.replies.object_read = { objects: [{ object: 'o1', name: '우리\n집', x: 40.2, z: 50 }, { object: 'o2', name: '내 종', x: 1, z: 2, placed_by_me: true }] }
  await w.say('object_read')
  await w.say('object_edit', { object: 'o1', set: { script_edits: [{ find: 'a', put: '새 글' }] } })
  assert.match(w.asked[0]!.detail, /'우리 집'\(x 40, z 50\)[^]*새 글/)
  await w.say('object_edit', { object: 'o1', undo: true })
  assert.match(w.asked[1]!.detail, /'우리 집'.*되돌립니다/)
  for (const placed of ['o1', 'o2', 'o3']) await w.say('renew', { placed })
  assert.match(w.asked[2]!.detail, /내가 놓은 물건 '우리 집'/)
  assert.match(w.asked[3]!.detail, /비서가 세계에 놓은 '내 종'/)
  assert.match(w.asked[4]!.detail, /비서가 세계에 놓은 '/)
  assert.deepEqual(w.did('renew').map(a => a.owned), [true, undefined, undefined])
})

test('승인 글은 주인의 언어로 보이고, 이름과 입력은 옮기지 않는다. 일하는 중에 언어가 바뀌면 따른다', async t => {
  let lang: Lang = 'en'
  const w = await room(t, { lang: () => lang })
  w.can = ['run', 'write']
  w.replies.object_read = { objects: [{ object: 'o1', name: '저장', x: 1, z: 2 }] }
  w.replies.room_plan = { plan: 'p1', items: [{ n: 1, name: '소파', price: 120 }, { n: 2, name: '의자', price: 0, from_inventory: true }] }
  await w.say('room_plan', { theme: 'cozy' })
  await w.say('object_read')
  await w.say('say', { text: '안녕' })
  await w.say('object_edit', { object: 'o1', undo: true })
  await w.say('room_furnish', { plan: 'p1' })
  lang = 'ja'
  await w.say('file_run', { dir: w.yard, command: 'true' })
  assert.deepEqual(w.asked.map(q => [q.tool, q.detail]), [
    ['Speak', 'The avatar speaks out loud. Everyone nearby hears it.\n\n{\n  "text": "안녕"\n}'],
    ['Edit my object', "Undoes the last edit to your object '저장'(x 1, z 2). Other people can see it."],
    ['Decorate a home', 'Places furniture in your home. Items: 2. Total cost: 120 Til.\n\n- 소파: 120 Til\n- 의자: from your inventory'],
    ['コマンドを実行', `このパソコンでコマンドを実行します。フォルダの外への書き込みとネットワークは遮断されています。\nフォルダ: ${w.yard}\nフォルダ内のファイル: 変更できる、削除できない\n\ntrue`],
  ])
})

test('주인의 화면 언어가 한국어가 아니면 AI에게 가는 설명, 오류, 답이 영어다. 일하는 중에 바뀌면 따른다', async t => {
  let lang: Lang = 'es'
  const w = await room(t, { lang: () => lang }), HANGUL = /[가-힣]/, text = async (name: string, input: object = {}) => JSON.stringify((await w.say(name, input)))
  assert.doesNotMatch(JSON.stringify(w.box.tools.list().map(({ doing, ...x }) => x)), HANGUL)
  assert.match(await text('nothing'), /nothing: no such tool/)
  assert.match(await text('look', { x: 1 }), /x: no such field. Fields you can use: none/)
  assert.match(await text('act', { do: '날기' }), /No such action: 날기\. You can use: .*wave/)
  assert.match(await text('model_make', { name: 'a', spec: {} }), /Give shapes in shapes/)
  assert.match(await text('help', { topic: 'shot' }), /takes a picture of how things look now/)
  w.decide = false
  assert.match(await text('say', { text: 'hola' }), /The owner did not allow it\. Do not look for another way around/)
  lang = 'ko'
  assert.match(await text('nothing'), /없는 도구입니다/)
  assert.match(await text('help', { topic: 'shot' }), /지금 모습을 찍는다/)
})

test('목록에 없는 곡과 테마는 묻지 않고 목록과 함께 돌려보낸다. 방송 주소는 따로 알린다', async t => {
  const w = await room(t)
  w.decide = false
  const music = { songs: { plaza: '잔잔한 광장 (합성)' }, radios: { 'love-radio': 'LOVE RADIO · 이탈리아' } }, decorate = { themes: { flowers: '꽃밭: 들꽃' }, density: { mid: '보통' } }
  const ask = async (tool: string, input: unknown) => { w.asked.length = 0; w.replies.choices = tool === 'land_music' ? music : decorate; return [await w.say(tool, input), w.asked.length] as const }
  for (const [tool, input, re] of [['land_music', { song: 'romantic' }, /없는 song입니다: romantic.*love-radio/], ['land_music', { song: 'love-radio' }, /없는 song/], ['land_music', { song: 'constructor' }, /없는 song/], ['land_music', { song: 'plaza', radio: 'love-radio' }, /하나만/], ['land_music', {}, /하나만/], ['land_decorate', { theme: 'flower' }, /없는 theme입니다.*flowers/], ['land_decorate', {}, /theme을 적으세요/]] as const) {
    const [said, asked] = await ask(tool, input)
    assert.match(said, re)
    assert.equal(asked, 0, JSON.stringify(input))
  }
  for (const [tool, input] of [['land_music', { song: 'plaza' }], ['land_music', { radio: 'LOVE RADIO' }], ['land_music', { off: true }], ['land_decorate', { theme: '꽃밭', density: 'mid' }], ['land_decorate', { clear: true }]] as const) assert.equal((await ask(tool, input))[1], 1, JSON.stringify(input))
  await ask('land_music', { url: 'https://radio.example.com/live.mp3' })
  assert.match(w.asked[0]!.detail, /IP 주소가 그 방송 서버에[^]*radio\.example\.com\/live\.mp3/)
  assert.equal(w.asked[0]!.kind, 'land_radio')
  w.asked.length = 0
  w.replies.choices = new Error('끊김')
  await w.say('land_music', { song: 'romantic' })
  assert.equal(w.asked.length, 1, '목록을 모르면 묻는다')
})

test('공방: 그림을 보여 주고 VRM 파일을 덮어쓰지 않고 남긴다. 직접 적은 신발은 모양을 먼저 올린다', async t => {
  const w = await room(t), picture = Buffer.from('그림').toString('base64')
  w.replies.avatar = { saved: true, picture, vrm: Buffer.from('glTF').toString('base64') }
  for (const [name, file] of [['../../나 <1>', '나 1.vrm'], ['나 1', '나 1-2.vrm']] as const) assert.deepEqual(JSON.parse(await w.say('avatar_make', { name, spec: { sex: 'male' } })), { saved: true, file })
  assert.deepEqual(fs.readdirSync(w.cwd).toSorted(), ['나 1-2.vrm', '나 1.vrm'])
  await w.say('garment_make', { name: '신', spec: { kind: 'shoes', shapes: [{ shape: 'box', size: [.08, .02, .2], at: [.05, .01, .03] }] } })
  assert.equal(w.files[0]!.kind, 'last')
  assert.deepEqual(w.did('garment'), [{ name: '신', spec: { kind: 'shoes', last: 'l1' }, preview: false }])
  await w.say('garment_make', { name: '단발', spec: { kind: 'hair' }, replace: 'h1' })
  assert.deepEqual(w.did('garment').at(-1), { name: '단발', spec: { kind: 'hair' }, replace: 'h1', preview: false })
  for (const [spec, replace] of [[{ kind: 'skirt' }, 'h1'], [{ kind: 'hair' }, '']] as const) assert.match(await w.say('garment_make', { name: 'x', spec, replace }), /머리카락/)
  assert.equal(w.did('garment').length, 2, '틀린 replace는 서버로 보내지 않는다')
  w.replies.body = { units: 'm', picture }
  assert.equal((await w.box.tools.call('body_read', {})).content.length, 2)
  assert.equal((await w.box.tools.call('body_read', { part: 'garment' })).content.length, 1)
})

test('기억과 알림의 글에서 비밀을 가리고, 폴더 밖의 파일은 올리지 않는다', async t => {
  const w = await room(t)
  await w.say('remember', { text: `열쇠는 ${KEY}` })
  await w.say('remind', { text: KEY, minutes: 3 })
  assert.deepEqual([w.did('remember')[0].text, w.did('remind')[0].text], ['열쇠는 [비밀 값 가림]', '[비밀 값 가림]'])
  fs.writeFileSync(path.join(w.cwd, 'a.glb'), '처음')
  fs.writeFileSync(path.join(w.cwd, '.env'), 'x')
  fs.symlinkSync(OUTSIDE, path.join(w.cwd, 'link'))
  for (const p of [OUTSIDE, '../yard', '.env', 'link', '.']) assert.match(await w.say('file_upload', { path: p, kind: 'model', name: 'x' }), /일하는 폴더 안의 파일만|막아 둔 파일|파일이 아닙니다/, p)
  assert.equal(w.asked.length, 0)
  w.decide = 'later'
  const up = w.say('file_upload', { path: 'a.glb', kind: 'model', name: 'x' })
  while (!w.asks.asking('t1')) await pause(1)
  fs.writeFileSync(path.join(w.cwd, 'a.glb'), '바꿈')
  w.asks.answer(w.asks.list()[0]!.id, true)
  await up
  assert.equal(w.files[0]!.bytes.toString(), '처음', '승인받는 동안 바뀐 것은 올리지 않는다')
})

test('물체 내려받기: 대시보드에서 묻고, 본 자리에만 쓰고, 있는 파일은 덮어쓰지 않는다', async t => {
  const w = await room(t), glb = Buffer.from('glTF 자료').toString('base64'), at = (f: string) => path.join(fs.realpathSync(w.cwd), f)
  w.replies.object_download = { name: '나무/의자', glb }
  const r = JSON.parse(await w.say('object_download', { item: 'i1', format: 'glb' }))
  assert.deepEqual(r, { saved: '나무의자.glb', folder: fs.realpathSync(w.cwd), name: '나무/의자', bytes: Buffer.from(glb, 'base64').length }, '파일의 내용은 AI에게 주지 않는다')
  assert.equal(w.asked.length, 1)
  assert.equal((w.asked[0] as { local?: boolean }).local, true, '게임이 아니라 대시보드에서 묻는다')
  assert.ok(w.asked[0]!.detail.includes('나무/의자') && w.asked[0]!.detail.includes(at('나무의자.glb')), w.asked[0]!.detail)
  assert.deepEqual(w.did('object_download'), [{ item: 'i1', format: 'glb', check: true }, { item: 'i1', format: 'glb' }])
  assert.equal(JSON.parse(await w.say('object_download', { object: 'o1', format: 'glb' })).saved, '나무의자-2.glb')
  assert.equal(JSON.parse(await w.say('object_download', { object: 'o1', format: 'glb', file: '내 것.glb' })).saved, '내 것.glb')
  // 안 될 일은 묻지 않는다
  const n = w.asked.length
  for (const file of ['../x', '/tmp/x', '.env', 'a/b', '', 'x\ny']) assert.match(await w.say('object_download', { item: 'i1', format: 'glb', file }), /파일 이름만/, file)
  assert.match(await w.say('object_download', { item: 'i1', format: 'glb', file: '내 것' }), /이미 있습니다/)
  assert.match(await w.say('object_download', { format: 'glb' }), /하나만/)
  assert.match(await w.say('object_download', { item: 'i1', object: 'o1', format: 'glb' }), /하나만/)
  w.permissions = { deny: ['Read(./비밀*)'] }
  assert.match(await w.say('object_download', { item: 'i1', format: 'glb', file: '비밀 의자' }), /막아 둔/)
  w.replies.object_download = new ServerError(422, '관리자가 허락한 사람만 받을 수 있습니다')
  assert.match(await w.say('object_download', { item: 'i1', format: 'glb' }), /관리자가 허락한/)
  assert.equal(w.asked.length, n)
  // 거절하면 받지도 쓰지도 않는다
  w.replies.object_download = { name: '탁자', glb }
  w.decide = false
  w.made.length = 0
  assert.match(await w.say('object_download', { item: 'i1', format: 'glb' }), /허락하지 않았습니다/)
  assert.deepEqual(w.did('object_download'), [{ item: 'i1', format: 'glb', check: true }])
  assert.ok(!fs.existsSync(at('탁자.glb')))
  // 승인받는 동안 같은 이름의 파일이 생기면 그대로 둔다
  w.decide = 'later'
  const late = w.say('object_download', { item: 'i1', format: 'glb' })
  while (!w.asks.asking('t1')) await pause(1)
  fs.writeFileSync(at('탁자.glb'), '주인의 것')
  w.asks.answer(w.asks.list()[0]!.id, true)
  assert.match(await late, /이미 있습니다/)
  assert.equal(fs.readFileSync(at('탁자.glb'), 'utf8'), '주인의 것')
  // settings.json의 allow로도 묻지 않게 할 수 없고, 파일을 막으면 보이지 않는다
  w.permissions = { allow: ['mcp__studio__object_download'] }
  w.decide = false
  assert.match(await w.say('object_download', { item: 'i1', format: 'glb', file: 'z' }), /허락하지 않았습니다/)
  w.access = { ...w.access, files: 'off' }
  assert.match(await w.say('object_download', { item: 'i1', format: 'glb' }), /여기서는 쓸 수 없는/)
})

const packed = (object: object, files: object[] = []) => {
  const j = Buffer.from(JSON.stringify({ format: 'tessera', version: 1, object, files })), head = Buffer.alloc(16)
  head.write('TESSERA\0', 'latin1')
  head.writeUInt32LE(1, 8)
  head.writeUInt32LE(j.length, 12)
  return Buffer.concat([head, j])
}

test('.tessera: 통째로 받아 저장하고, 올릴 때는 든 것과 틸을 보이고 승인받은 만큼만 낸다', async t => {
  const w = await room(t), inner = { script: 'x', contents: [{ type: 'script', data: {} }] }, b = packed({ name: '상자', prims: [{}, {}], script: 'on touch {}', contents: [{ type: 'object', data: inner }, { type: 'note', data: {} }] }, [{ kind: 'image' }, { kind: 'model' }, { kind: 'image' }])
  w.replies.object_download = { name: '상자', tessera: b.toString('base64') }
  assert.equal(JSON.parse(await w.say('object_download', { item: 'i1', format: 'tessera' })).saved, '상자.tessera')
  assert.deepEqual(fs.readFileSync(path.join(w.cwd, '상자.tessera')), b)
  assert.match(w.asked[0]!.detail, /스크립트와 내용물까지/)
  w.replies.object_download = { name: '상자', tessera: Buffer.from('glTF').toString('base64') }
  assert.match(await w.say('object_download', { item: 'i1', format: 'tessera' }), /형식이 달라/)
  await w.say('file_upload', { path: '상자.tessera', kind: 'tessera', name: '새 상자' })
  assert.match(w.asked.at(-1)!.detail, /부품 2개, 스크립트 3개, 내용물 3개\n.*틸이 20개까지[^]*상자\.tessera/)
  assert.deepEqual([w.files[0]!.kind, w.files[0]!.name, w.files[0]!.more], ['tessera', '새 상자', { cost: 20 }])
  assert.deepEqual(w.files[0]!.bytes, b)
  const n = w.asked.length
  fs.writeFileSync(path.join(w.cwd, 'bad.tessera'), 'glTF')
  assert.match(await w.say('file_upload', { path: 'bad.tessera', kind: 'tessera', name: 'x' }), /손상되었습니다/)
  assert.equal(w.asked.length, n, '읽을 수 없는 파일은 묻지 않는다')
})

test('파일 도구: 주인이 허락한 것만 보이고, 실행은 승인을 받는다', async t => {
  const w = await room(t), seen = () => w.box.tools.list().map(x => x.name).filter(n => /^file_(?!upload|list|read)/.test(n)), file = path.join(w.yard, 'a.txt')
  assert.deepEqual(seen(), [])
  assert.match(await w.say('file_write', { path: file, content: 'x' }), /여기서는 쓸 수 없는/)
  w.can = ['write']
  assert.deepEqual(seen(), ['file_write', 'file_edit'])
  await w.say('file_write', { path: file, content: '안녕' })
  assert.equal(fs.readFileSync(file, 'utf8'), '안녕')
  assert.match(await w.say('file_write', { path: path.join(w.dir, 'x'), content: 'x' }), /허락된 폴더가 아닙니다/)
  w.can = ['run']
  w.decide = false
  assert.match(await w.say('file_run', { dir: w.yard, command: 'echo 1' }), /허락하지 않았습니다/)
  assert.match(w.asked[0]!.detail, /echo 1/)
  w.box.begin({ ...w.job, files: false })
  assert.deepEqual(seen(), [])
})

test('명령 실행: 폴더에서 허용했을 때만 묻지 않고, 비밀 값은 그래도 거절한다', async t => {
  const w = await room(t), go = (command: string) => w.say('file_run', { dir: w.yard, command })
  w.can = ['run']
  w.decide = false
  assert.match(await go('echo 1'), /허락하지 않았습니다/)
  w.autoRun = true
  w.access = { ...w.access, files: 'ask' }
  const said = await go('echo 안녕')
  if (process.platform === 'darwin') assert.match(said, /안녕/)
  assert.equal(w.asked.length, 1, '일하는 폴더를 묻기로 해도 이 폴더의 명령은 허용이다')
  assert.match(await go(`echo ${KEY}`), /그 값을 빼고/)
  w.permissions = { ask: ['mcp__studio__file_run'] }
  assert.match(await go('echo 1'), /허락하지 않았습니다/)
  assert.equal(w.asked.length, 2)
  w.can = []
  assert.match(await go('echo 1'), /여기서는 쓸 수 없는/)
})

test('일하는 폴더 읽기: 파일을 못 읽는 AI에게만 주고, 밖과 비밀과 막은 것은 보이지 않는다', async t => {
  const w = await room(t), P = (f: string) => path.join(w.cwd, f)
  assert.match(await w.say('file_read', { path: 'a.md' }), /여기서는 쓸 수 없는/)
  w.box.begin({ ...w.job, files: false })
  fs.mkdirSync(P('sub'))
  for (const f of ['a.md', '.env', 'mcp.json', 'sub/장부.txt']) fs.writeFileSync(P(f), '글')
  fs.writeFileSync(P('b.bin'), 'a\0b')
  fs.symlinkSync(w.yard, P('yard'))
  w.permissions = { deny: ['Read(장부.txt)'] }
  assert.deepEqual((await w.say('file_list')).split('\n').toSorted(), ['a.md', 'b.bin', 'sub/', 'yard'])
  assert.equal(await w.say('file_list', { path: 'sub' }), '(비어 있음)')
  assert.equal(await w.say('file_read', { path: 'a.md' }), '글')
  for (const [p, re] of [['.env', /막아 둔/], ['mcp.json', /막아 둔/], ['sub/장부.txt', /막아 둔/], ['yard', /폴더 안의 파일만/], ['../work2', /파일이 없습니다/], [OUTSIDE, /폴더 안의 파일만/], ['b.bin', /글 파일이 아닙니다/], ['sub', /파일이 아닙니다\. 폴더 안은 file_list/]] as const) assert.match(await w.say('file_read', { path: p }), re, p)
  assert.equal(w.asked.length, 0)
  w.decide = false
  w.permissions = { ask: ['Read(**)'] }
  const no = await w.box.tools.call('file_read', { path: 'a.md' })
  assert.deepEqual([w.asked[0]!.tool, no.refused], ['파일 읽기', true])
  w.permissions = { deny: ['Read(/x)'] }
  assert.match(await w.say('file_read', { path: 'a.md' }), /막아 둔/)
})

test('연결은 접근 수준이 정한다. settings.json의 allow로는 열리지 않고 deny로는 막힌다', async t => {
  const w = await room(t), ask = (tool: string) => w.gate.foreign({ tool, input: {} }, { talk: 't1', mode: 'work', server: w.server, signal: w.job.signal })
  w.permissions = { allow: ['mcp__a__get_x', 'WebSearch'], deny: ['mcp__claude_ai_Slack__slack_read_file'] }
  w.access = { ...w.access, search: 'off', links: { Slack: { read: 'allow', write: 'allow' } } }
  assert.match((await ask('mcp__a__get_x')).why!, /허락하지 않은/)
  assert.match((await ask('WebSearch')).why!, /허락하지 않은/)
  assert.deepEqual(await ask('mcp__claude_ai_Slack__slack_send_message'), { ok: true })
  assert.match((await ask('mcp__claude_ai_Slack__slack_read_file')).why!, /막아 둔/)
  assert.equal(w.asked.length, 0)
})

test('세계 밖의 일은 대시보드에서만 묻는다. 게임 서버에는 묻지 않고, 서버가 보낸 승인은 듣지 않는다', async t => {
  const w = await room(t), sent: unknown[] = [], ask = w.server.ask, wait: boolean[] = [], slack = 'mcp__claude_ai_Slack__slack_send_message'
  w.server.ask = q => { sent.push(q); return ask(q) }
  w.decide = 'later'
  const go = (signal = w.job.signal) => w.gate.foreign({ tool: slack, input: { message: '안녕' } }, { talk: 't1', mode: 'work', server: w.server, signal, onWait: on => { wait.push(on) } })
  let done = false
  const a = go().then(r => { done = true; return r }), [q] = w.asks.list()
  for (const id of [q!.id, 'q1', 't1']) w.approvals.answer({ id, ok: true })
  await pause(30)
  assert.deepEqual([done, sent, wait, w.asks.asking('t1')], [false, [], [true], true])
  assert.match(q!.detail, /안녕/)
  assert.deepEqual([w.asks.answer('없음', true), w.asks.answer(q!.id, true), w.asks.answer(q!.id, true)], [false, true, false])
  assert.deepEqual([await a, wait], [{ ok: true }, [true, false]])
  for (const v of ['yes', 1, undefined, false]) { const b = go(); w.asks.answer(w.asks.list()[0]!.id, v); assert.match((await b).why!, /거절함.*대시보드에서 허락하지/) } // true가 아니면 거절이다
  const halt = new AbortController(), c = go(halt.signal)
  halt.abort()
  assert.match((await c).why!, /일이 끝남/)
  const d = go() // 기다리는 사이에 막으면 허락해도 하지 않는다
  w.access = { ...w.access, links: {} }
  w.asks.answer(w.asks.list()[0]!.id, true)
  assert.match((await d).why!, /그사이/)
  w.access = { ...w.access, links: { Slack: { read: 'ask', write: 'ask' } } }
  w.asks.serve(false)
  assert.match((await go()).why!, /대시보드가 꺼져/)
  assert.deepEqual([w.asks.list(), sent], [[], []])
})

test('파일도 묻고 허용이면 읽기, 쓰기, 지우기마다 대시보드에서 묻는다', async t => {
  const w = await room(t), file = path.join(w.yard, 'a.txt')
  w.can = ['write', 'delete']
  w.ask = ['read', 'write', 'delete']
  w.decide = false
  assert.match(await w.say('file_write', { path: file, content: '길게 '.repeat(2000) }), /거절함/)
  assert.deepEqual([fs.existsSync(file), w.asked.length, w.asked[0]!.local], [false, 1, true])
  w.decide = true
  await w.say('file_write', { path: file, content: '글' })
  assert.equal(fs.readFileSync(file, 'utf8'), '글')
  await w.say('file_delete', { path: file })
  assert.equal(w.asked.length, 3)
  const rules = JSON.parse(fs.readFileSync(new URL('../../settings.json', import.meta.url), 'utf8')).permissions
  rules.deny.push('Read(data/**)')
  w.permissions = { ...rules, additionalDirectories: [w.yard] }
  const read = (f: string) => w.gate.foreign({ tool: 'Read', input: { file_path: f } }, { talk: 't1', mode: 'work', server: w.server, signal: w.job.signal })
  assert.deepEqual(await read(path.join(w.yard, 'b.txt')), { ok: true }, '읽을 폴더의 것은 묻는다')
  for (const f of [path.join(w.yard, '.env'), path.join(w.yard, 'data/x.txt'), path.join(w.yard, '../x.txt'), OUTSIDE]) assert.equal((await read(f)).ok, false, f)
  assert.deepEqual(await read(path.join(w.cwd, 'c.txt')), { ok: true }, '일하는 폴더는 허용이라 묻지 않는다')
  assert.equal(w.asked.length, 4, '폴더 밖과 비밀, 막은 경로는 묻지도 않는다')
  rules.deny.push('Read')
  assert.equal((await read(path.join(w.yard, 'b.txt'))).ok, false)
})

test('안 될 파일 일은 묻지 않고 거절한다. 읽기도 묻는 폴더이면 old가 있는지 미리 말하지 않는다', async t => {
  const w = await room(t), file = path.join(w.yard, 'a.txt')
  w.can = ['write', 'delete']
  w.ask = ['write', 'delete']
  fs.writeFileSync(file, '가나가')
  assert.match(await w.say('file_delete', { path: path.join(w.yard, 'none') }), /파일이 없습니다/)
  assert.match(await w.say('file_delete', { path: w.yard }), /폴더 전체는/)
  assert.match(await w.say('file_edit', { path: file, old: '다', new: '' }), /old가 파일에 없습니다/)
  assert.match(await w.say('file_edit', { path: file, old: '가', new: '' }), /old가 2곳에/)
  assert.match(await w.say('file_write', { path: w.yard, content: '' }), /파일의 경로를/)
  assert.deepEqual([w.asked.length, fs.readFileSync(file, 'utf8')], [0, '가나가'])
  w.ask = ['read', 'write', 'delete']
  w.decide = false
  assert.match(await w.say('file_edit', { path: file, old: '다', new: '' }), /거절함/)
  assert.equal(w.asked.length, 1)
  w.decide = true
  await w.say('file_edit', { path: file, old: '나', new: '다' })
  assert.equal(fs.readFileSync(file, 'utf8'), '가다가')
})

test('폴더마다, 일마다 따로 묻는다', async t => {
  const w = await room(t), file = path.join(w.yard, 'a.txt'), link = path.join(w.yard, 'link')
  w.can = ['write', 'delete']
  w.ask = ['delete']
  w.access = { ...w.access, files: 'ask' }
  w.permissions = { additionalDirectories: [w.yard] }
  await w.say('file_write', { path: file, content: '글' })
  assert.deepEqual([fs.readFileSync(file, 'utf8'), w.asked.length], ['글', 0], '일하는 폴더를 묻기로 해도 이 폴더의 쓰기는 허용이다')
  w.decide = false
  assert.match(await w.say('file_delete', { path: file }), /거절함/)
  fs.symlinkSync(OUTSIDE, link)
  assert.match(await w.say('file_delete', { path: link }), /거절함/)
  assert.deepEqual([fs.existsSync(file), fs.existsSync(link), w.asked.length], [true, true, 2])
  assert.match(await w.say('file_write', { path: '/etc/x', content: '' }), /허락된 폴더가 아닙니다/)
  const look = async (tool: string, input: object) => (await w.gate.foreign({ tool, input }, { talk: 't1', mode: 'work', server: w.server, signal: w.job.signal })).ok
  assert.equal(w.asked.length, 2, '밖은 묻지도 않는다')
  assert.deepEqual([await look('Read', { file_path: file }), await look('Grep', { pattern: 'x', path: w.yard }), await look('Glob', { pattern: `${w.yard}/**` , path: w.yard })], [true, true, true])
  assert.deepEqual([await look('Read', { file_path: path.join(w.cwd, 'a') }), await look('Grep', { pattern: 'x' }), await look('Read', { file_path: link })], [false, false, false], '일하는 폴더는 묻고, 밖을 가리키는 바로가기는 거절한다')
  assert.equal(w.asked.length, 4)
})

test('하위 폴더를 막으면 바로 안의 파일만 읽고 쓴다. 묻지도 않는다', async t => {
  const w = await room(t), sub = path.join(w.yard, 'sub'), deep = path.join(sub, 'a.txt'), top = path.join(w.yard, 'a.txt'), link = path.join(w.yard, 'link')
  fs.mkdirSync(sub)
  for (const f of [deep, top]) fs.writeFileSync(f, '글')
  fs.symlinkSync(sub, link)
  w.can = ['write', 'delete']
  w.ask = ['read', 'write', 'delete']
  w.permissions = { additionalDirectories: [w.yard] }
  const look = async (tool: string, input: object) => (await w.gate.foreign({ tool, input }, { talk: 't1', mode: 'work', server: w.server, signal: w.job.signal })).ok
  assert.ok(await look('Read', { file_path: deep }), '막지 않으면 된다')
  w.flat = true
  w.asked.length = 0
  for (const [tool, input] of [['Read', { file_path: deep }], ['Read', { file_path: path.join(link, 'a.txt') }], ['Grep', { pattern: 'x', path: sub }], ['Glob', { pattern: '*', path: link }]] as const) assert.equal(await look(tool, input), false, JSON.stringify(input))
  for (const p of [deep, path.join(w.yard, 'new/a.txt')]) assert.match(await w.say('file_write', { path: p, content: 'x' }), /하위 폴더는 막혀/)
  for (const p of [deep, sub]) assert.match(await w.say('file_delete', { path: p }), /하위 폴더는 막혀/)
  assert.deepEqual([w.asked.length, fs.readFileSync(deep, 'utf8')], [0, '글'])
  assert.deepEqual([await look('Read', { file_path: top }), await look('Grep', { pattern: 'x', path: w.yard }), await look('Glob', { pattern: '**/*', path: w.yard })], [true, true, true])
  await w.say('file_write', { path: top, content: '새 글' })
  assert.equal(fs.readFileSync(top, 'utf8'), '새 글')
  await w.say('file_delete', { path: link })
  assert.deepEqual([fs.existsSync(link), fs.existsSync(deep)], [false, true], '바로가기만 지운다')
})

test('기본 수준에서는 폴더를 열어 두었어도 파일 도구가 없다', async t => {
  for (const files of [true, false]) {
    const w = await room(t, { files })
    w.can = ['write', 'delete', 'run']
    assert.ok(w.box.tools.list().some(x => x.name.startsWith('file_')))
    for (const a of [BASIC, { ...w.access, files: 'off' as const }]) {
      w.access = a
      assert.deepEqual(w.box.tools.list().filter(x => x.name.startsWith('file_')), [])
      for (const x of ['file_read', 'file_upload', 'file_write', 'file_run', 'file_delete']) assert.match(await w.say(x, { path: 'a' }), /여기서는 쓸 수 없는/, x)
    }
  }
})

test('접근 수준의 파일: 없거나 깨지거나 모르는 값이면 막은 것으로 본다', t => {
  const dir = tempDir('access'), file = path.join(dir, 'access.json'), a = openAccess(file)
  assert.deepEqual(a.now(), BASIC)
  for (const s of ['{깨짐', '[]', 'null', '"custom"', '{"level":"full","files":true}', '{"level":["custom"],"files":true}']) { fs.writeFileSync(file, s); assert.equal(a.now(), BASIC, s) }
  fs.writeFileSync(file, JSON.stringify({ level: 'custom', files: 'yes', search: 'always', links: { Slack: { read: 'allow', write: 1 }, x: 'allow' } }))
  assert.deepEqual(a.now(), { level: 'custom', files: 'off', search: 'off', fetch: 'off', links: { Slack: { read: 'allow', write: 'off' } } })
  const good = { level: 'custom', files: 'allow', search: 'allow', fetch: 'off', links: { Slack: { read: 'ask', write: 'off' } } }
  for (const bad of [{}, { ...good, level: 'full' }, { ...good, files: 1 }, { ...good, fetch: 'x' }, { ...good, links: [] }, { ...good, links: { a: { read: 'ask' } } }]) assert.throws(() => a.save(bad), /접근 수준을 읽을 수 없습니다/)
  a.save(good)
  ownerOnly(fs.statSync(file).mode)
  assert.deepEqual(a.now(), good)
  a.save({ ...good, level: 'basic' })
  assert.deepEqual([a.now(), a.view().files], [BASIC, 'allow'], '골라 둔 것은 남지만 쓰지 못한다')

  const wide = good as Access, N = ['Slack']
  assert.deepEqual(['Bash', 'WebSearch', 'mcp__claude_ai_Slack__slack_read_channel', 'mcp__claude_ai_Slack__slack_send_message', 'mcp__constructor__get'].map(x => levelFor(wide, x, [...N, 'constructor'])), ['off', 'allow', 'ask', 'off', 'off'])
  assert.deepEqual([covers(wide, wide), covers(wide, BASIC), covers(BASIC, wide), covers({ ...wide, links: {} }, wide), covers({ ...wide, search: 'ask' }, wide), covers(wide, undefined)], [true, true, false, false, true, false])
})

test('채팅: 몸을 움직이는 도구와 넘기기만 있고, 묻는 일은 하지 않는다', async t => {
  const w = await room(t, { mode: 'chat' })
  assert.deepEqual(w.box.tools.list().map(x => x.name).toSorted(), ['act', 'hand_over', 'leave', 'look', 'use', 'walk_to'])
  for (const x of ['items', 'say', 'remember', 'file_write', 'help']) assert.match(await w.say(x, {}), /여기서는 쓸 수 없는/, x)
  w.permissions = { ask: ['mcp__studio__use'] }
  assert.match(await w.say('use'), /채팅에서는 할 수 없는/)
  assert.deepEqual([w.made, w.asked], [[], []])
  assert.equal(w.box.end().handed, false)
  w.box.begin(w.job)
  await w.say('hand_over')
  assert.equal(w.box.end().handed, true)
  w.box.begin({ ...w.job, mode: 'work' })
  assert.match(await w.say('hand_over'), /여기서는 쓸 수 없는/)
})

test('놀이의 차례: use만 있고, 주인이 묻게 한 것은 비서 창에서처럼 묻는다', async t => {
  const w = await room(t, { mode: 'game' })
  assert.deepEqual(w.box.tools.list().map(x => x.name), ['use'])
  for (const x of ['look', 'say', 'hand_over', 'remember']) assert.match(await w.say(x, {}), /여기서는 쓸 수 없는/, x)
  await w.say('use', { object: 'o1' })
  assert.equal(w.made.length, 1)
})

test('참가한 게임의 차례: play만 있고, usergame의 state, press, go만 된다', async t => {
  const w = await room(t, { mode: 'usergame' })
  assert.deepEqual(w.box.tools.list().map(x => x.name), ['play'])
  for (const [x, i] of [['use', { object: 'o1' }], ['say', {}]] as const) assert.match(await w.say(x, i), /여기서는 쓸 수 없는/, x)
  for (const i of [{ game: 'usergame', do: 'stop' }, { game: 'usergame', do: 'start' }, { game: 'angle', do: 'water' }, { game: 'hunt', do: 'state' }]) assert.match(await w.say('play', i), /state, press, go만/)
  assert.equal(w.made.length, 0)
  for (const i of [{ game: 'usergame', do: 'state' }, { game: 'usergame', do: 'press', set: { button: 0 } }, { game: 'usergame', do: 'go', set: { zone: 1 } }]) await w.say('play', i)
  assert.equal(w.made.length, 3)
})

test('그림을 못 보는 모델에는 그림을 빼고 알리고, 뜻밖의 오류는 기록한다', async t => {
  const w = await room(t, { images: false }), r = await w.box.tools.call('image_draw', { spec: {} })
  assert.ok(r.content.every(c => c.type === 'text'))
  assert.match(JSON.stringify(r), /그림을 볼 수 없어/)
  w.replies.look = new TypeError('고장')
  assert.match(await w.say('look'), /하지 못했습니다: 고장/)
  assert.equal(w.logs.length, 1)
})

// ---------- MCP ----------
test('MCP: 목록과 답이 같고, 승인도 같은 문을 지나며, 다음 일에도 이어 쓴다', async t => {
  const w = await room(t), info = w.box.tools.mcp(), mcp = connect(info)
  t.after(() => mcp.close())
  assert.equal(info, w.box.tools.mcp(), '대화마다 하나')
  assert.deepEqual(Object.keys(info.env).toSorted(), ['TESSERA_TOOLS_TOKEN', 'TESSERA_TOOLS_URL'])
  assert.deepEqual((await mcp.list()).map(x => x.name), w.box.tools.list().map(x => x.name))
  const raw = await mcp.raw()
  assert.deepEqual(raw.find((x: any) => x.name === 'items_delete').annotations, { readOnlyHint: false, destructiveHint: true, openWorldHint: false })
  w.decide = false
  const r = await mcp.call('place', { item: 'i1' })
  assert.ok(r.error && /허락하지 않았습니다/.test(w.read(r)))
  w.box.end()
  assert.match(w.read(await mcp.call('look', {})), /끝난 일/)
  w.box.begin(w.job)
  assert.match(w.read(await mcp.call('look', {})), /"do":"look"/)
  await assert.rejects(mcp.ask('없는 것'), /not found/)
  const post = (token: string, to = '/list') => fetch(info.env.TESSERA_TOOLS_URL + to, { method: 'POST', body: '{}', headers: { Authorization: `Bearer ${token}` } })
  assert.equal((await post('')).status, 403)
  assert.equal((await post('a'.repeat(64))).status, 403)
  w.box.close()
  assert.equal((await post(info.env.TESSERA_TOOLS_TOKEN!)).status, 403, '닫은 대화의 토큰은 쓸 수 없다')
})

test('MCP: 에이전트가 그만두거나 꺼지면 나중에 승인해도 하지 않는다', async t => {
  const w = await room(t), mcp = connect(w.box.tools.mcp())
  w.decide = 'later'
  for (const quit of [mcp.cancel, mcp.close]) {
    void mcp.call('place', { item: 'i1' })
    while (!w.approvals.asking('t1')) await pause(5)
    quit()
    while (w.approvals.asking('t1')) await pause(5)
    w.approvals.answer({ id: w.lastId, ok: true })
  }
  await pause(20)
  assert.deepEqual(w.made, [])
})
