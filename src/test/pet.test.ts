// 반려동물에게 한 말: 서버에서 받아 AI에 맡기고, 정한 동작을 돌려준다. 비서와 다른 AI를 쓸 수 있다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { openApp } from '../app.ts'
import { readConfig } from '../config.ts'
import { tools } from '../tools/index.ts'
import { fakeClaude, tempDir } from './fake-program.ts'
import { fakeServer, KEY } from './fake-server.ts'

const until = async <T>(f: () => T | Promise<T>, what: string): Promise<NonNullable<T>> => { for (let i = 0; i < 800; i++) { const v = await f(); if (v) return v as NonNullable<T>; await pause(10) } assert.fail(`시간 초과: ${what}`) }
async function open(t: TestContext) {
  const dir = tempDir('pet'), w = await fakeServer(), out: string[] = []
  t.after(() => w.close())
  const app = await openApp({ ...readConfig({ TESSERA_URL: w.url, TESSERA_KEY: KEY, ENGINE: 'claude', DASHBOARD_PORT: '0', CLAUDE_BIN: fakeClaude(dir), WORK_DIR: path.join(dir, 'work'), MCP_FILE: path.join(dir, 'mcp.json') }), port: 0 }, s => { out.push(s) }, { slow: 20 })
  t.after(() => app.close())
  await until(() => w.waits, '연결')
  const post = async (name: string, a: object) => { const r = await fetch(`http://127.0.0.1:${app.port}/api/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) }); return { status: r.status, ...await r.json() as any } }
  const state = async () => (await (await fetch(`http://127.0.0.1:${app.port}/api/state`)).json()) as any
  const pets = (id: string) => w.got.filter(m => m.op === 'pet' && m.job === id), told = (id: string) => until(() => pets(id)[0], id)
  const say = (id: string, text: string, more: object = {}) => { w.pets.push({ id, text, pet: { kind: 'cat', trick: '구르기', room: 8 }, ...more }) }
  return { w, dir, out, app, post, state, pets, told, say, data: path.join(dir, 'work/.tessera/v2') }
}
const order = (a: object) => `세계 ${JSON.stringify(['pet_order', a])}`

test('반려동물에게 한 말을 듣고 동작을 돌려준다. 같은 말을 두 번 하지 않고, 기록에 말의 내용을 적지 않는다', async t => {
  const { w, out, say, told, pets, state, data } = await open(t), now = [{ act: 'go', to: ['벤치', 'bench'] }, { act: 'sit' }]
  assert.ok(w.got.find(m => m.op === 'hello')?.can.includes('pet'))
  say('j1', order({ now, teach: null }))
  assert.deepEqual([(await told('j1')).do, (await told('j1')).args], ['done', { now }])
  assert.equal(w.pets.length, 0, '받았다고 알린다')
  say('j1', order({ now }))
  say('j2', order({ teach: { cue: 'word', word: '빵', do: [{ act: 'lie' }] } }), { lang: 'ja' })
  assert.deepEqual((await told('j2')).args, { teach: { cue: 'word', word: '빵', do: [{ act: 'lie' }] } })
  assert.equal(pets('j1').length, 1)
  const h = await until(async () => { const L = (await state()).history; return L.length === 2 && L }, '기록')
  assert.deepEqual(h.map((x: any) => [x.pet, x.end, x.talk]), [[true, 'done', ''], [true, 'done', '']])
  assert.doesNotMatch(out.join('\n') + fs.readFileSync(path.join(data, 'history.json'), 'utf8'), /벤치|빵/)
  assert.equal(fs.existsSync(path.join(data, 'talks')) && fs.readdirSync(path.join(data, 'talks')).length > 0, false, '비서의 대화에 남지 않는다')
})

test('도구: 반려동물의 세션에는 pet_order만, 다른 세션에는 그 도구가 없다', async t => {
  const { w, say, told, pets } = await open(t)
  assert.deepEqual(tools.filter(x => x.pet).map(x => x.name), ['pet_order'])
  say('a', '세계 ["remember",{"text":"x"}]')
  assert.deepEqual([(await told('a')).do, (await told('a')).args], ['fail', { why: 'lost' }])
  assert.equal(w.all('make').length, 0)
  say('b', order({ now: [{ act: 'spin' }], cannot: 'unclear' }))
  assert.equal((await told('b')).do, 'fail')
  assert.equal(pets('b').length, 1)
  const talk = w.say(order({ now: [{ act: 'spin' }] }))
  assert.match(await until(() => w.said(talk)[0], '답'), /쓸 수 없는 도구/)
})

test('비서와 반려동물에 서로 다른 AI를 정한다', async t => {
  const { dir, say, told, post, state, data, w } = await open(t)
  let s = await state()
  assert.deepEqual([s.pet.on, s.pet.same, s.pet.ai.engine], [true, true, ''])
  // 모델만 다른 같은 종류의 AI
  assert.equal((await post('save', { who: 'pet', engine: 'claude', options: { model: 'small-1' } })).status, 200)
  s = await state()
  assert.deepEqual([s.ai.engine, s.ai.model, s.pet.same, s.pet.ai.engine, s.pet.ai.model], ['claude', '', false, 'claude', 'small-1'])
  say('a', order({ now: [{ act: 'spin' }] }))
  assert.equal((await told('a')).do, 'done')
  const talk = w.say('비서의 일')
  await until(() => w.said(talk)[0], '비서')
  const h = await until(async () => { const L = (await state()).history; return L.length === 2 && L }, '기록')
  assert.deepEqual(h.map((x: any) => [x.pet, x.model]), [[true, 'small-1'], [undefined, undefined]])
  assert.ok(fs.existsSync(path.join(data, 'pet-engine.json')) && !fs.existsSync(path.join(data, 'engine.json')))
  // 종류와 주소가 다른 AI. 비서의 것은 그대로다
  await post('save', { who: 'pet', engine: 'ollama', options: { model: 'tiny', url: 'http://127.0.0.1:9' } })
  s = await until(async () => { const x = await state(); return x.pet.health && x }, '상태')
  assert.deepEqual([s.ai.engine, s.pet.ai.engine, s.pet.ai.model, s.pet.health.ok, s.health.ok], ['claude', 'ollama', 'tiny', false, true])
  say('b', order({ now: [{ act: 'spin' }] }))
  assert.deepEqual((await told('b')).args, { why: 'lost' })
  assert.ok((await until(async () => { const x = await state(); return x.pet.fault && x }, '까닭')).pet.fault)
  // 다시 비서와 같은 AI로. 골라 둔 것은 남는다
  await post('save', { who: 'pet', engine: '' })
  s = await state()
  assert.deepEqual([s.pet.same, s.pet.fault, s.pet.ai.engine], [true, '', 'ollama'])
  say('c', order({ now: [{ act: 'spin' }] }))
  assert.equal((await told('c')).do, 'done')
  assert.equal((await post('save', { who: 'pet', engine: '없음' })).status, 400)
  assert.equal((await state()).pet.same, true)
  assert.ok(dir)
})

test('대시보드에서 끄면 AI를 부르지 않고 까닭을 알린다. 켜고 끈 것은 남는다', async t => {
  const { say, told, post, state, data } = await open(t)
  assert.equal((await post('pet', { on: 'x' })).status, 400)
  await post('pet', { on: false })
  say('a', order({ now: [{ act: 'spin' }] }))
  assert.deepEqual([(await told('a')).do, (await told('a')).args], ['fail', { why: 'off' }])
  assert.deepEqual([(await state()).history.length, JSON.parse(fs.readFileSync(path.join(data, 'pet.json'), 'utf8')).on], [0, false])
})

test('새로 한 말이 앞의 말을 대신하고, 연결이 바뀌면 그만둔다', async t => {
  const { w, say, told, pets, state } = await open(t)
  say('a', '오래')
  await until(() => !w.pets.length, '받음')
  say('b', order({ now: [{ act: 'hop' }] }))
  assert.equal((await told('b')).do, 'done')
  assert.equal(pets('a').length, 0)
  say('c', '오래')
  await until(() => !w.pets.length, '받음')
  w.before = m => (m.op === 'wait' && w.hellos < 2 ? [409, { error: '연결이 끊겨 다시 연결해야 합니다' }] : undefined)
  await until(() => w.hellos > 1, '다시 연결')
  assert.equal(pets('c').length, 0)
  say('d', order({ now: [{ act: 'hop' }] }))
  assert.equal((await told('d')).do, 'done')
  assert.deepEqual((await until(async () => { const L = (await state()).history; return L.length === 4 && L }, '기록')).map((x: any) => x.end), ['stop', 'done', 'stop', 'done'])
})
