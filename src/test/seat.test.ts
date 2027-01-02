// 자세 맞추기 창에서 말로 한 요청: 비서의 AI가 값만 고르고, 비서의 대화와 기억, 다른 도구에는 닿지 않는다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { openApp } from '../app.ts'
import { readConfig } from '../config.ts'
import { tools } from '../tools/index.ts'
import seat_try from '../tools/seat_try.ts'
import { fakeClaude, tempDir } from './fake-program.ts'
import { fakeServer, KEY } from './fake-server.ts'

const until = async <T>(f: () => T | Promise<T>, what: string): Promise<NonNullable<T>> => { for (let i = 0; i < 800; i++) { const v = await f(); if (v) return v as NonNullable<T>; await pause(10) } assert.fail(`시간 초과: ${what}`) }
async function open(t: TestContext) {
  const dir = tempDir('seat'), w = await fakeServer(), out: string[] = []
  t.after(() => w.close())
  const app = await openApp({ ...readConfig({ TESSERA_URL: w.url, TESSERA_KEY: KEY, ENGINE: 'claude', DASHBOARD_PORT: '0', CLAUDE_BIN: fakeClaude(dir), WORK_DIR: path.join(dir, 'work'), MCP_FILE: path.join(dir, 'mcp.json') }), port: 0 }, s => { out.push(s) }, { slow: 20 })
  t.after(() => app.close())
  await until(() => w.waits, '연결')
  const answers = (id: string) => w.got.filter(m => m.op === 'seat' && m.job === id)
  return { w, out, answers, told: (id: string) => until(() => answers(id)[0], id), say: (id: string, text: string) => { w.seats.push({ id, text, seat: { now: null, found: { armL: [.3, .2, 0] }, parts: [], choices: {} } }) }, data: path.join(dir, 'work/.tessera/v2') }
}
const order = (a: object) => `세계 ${JSON.stringify(['seat_pick', a])}`

test('요청을 듣고 자세의 값을 한 번 돌려준다. 기록에 말의 내용을 적지 않고, 비서의 대화에 남기지 않는다', async t => {
  const { w, out, say, told, answers, data } = await open(t), fit = { base: 'crossed', hands: { l: 'arm' }, tilt: 15 }
  assert.ok(w.got.find(m => m.op === 'hello')?.can.includes('seat'))
  say('j1', order({ fit }))
  const a = await told('j1')
  assert.deepEqual([a.do, a.args], ['done', { fit }])
  assert.equal(w.seats.length, 0, '받았다고 알린다')
  say('j1', order({ fit }))
  say('j2', order({ cannot: 'unclear' }))
  assert.deepEqual((await told('j2')).args, { cannot: 'unclear' })
  assert.equal(answers('j1').length, 1, '같은 요청을 두 번 하지 않는다')
  const file = path.join(data, 'history.json')
  await until(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).length === 2, '기록')
  assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).every((x: any) => x.seat === true && x.end === 'done'))
  assert.doesNotMatch(out.join('\n') + fs.readFileSync(file, 'utf8'), /crossed/)
  assert.equal(fs.existsSync(path.join(data, 'talks')) && fs.readdirSync(path.join(data, 'talks')).length > 0, false)
})

test('자세의 세션에는 seat_pick만 있고, 다른 세션에는 그 도구가 없다. 쓸 답이 없으면 실패를 알린다', async t => {
  const { w, say, told } = await open(t)
  assert.deepEqual(tools.filter(x => x.seat).map(x => x.name), ['seat_pick'])
  for (const [id, text] of [['a', '세계 ["remember",{"text":"x"}]'], ['b', order({ fit: { base: 'upright' }, cannot: 'cannot' })], ['c', order({ fit: { base: 'fly' } })], ['d', '세계 ["seat_save",{"object":"o","fit":null}]']] as const) {
    say(id, text)
    const r = await told(id)
    assert.deepEqual([r.do, r.args], ['fail', { why: 'lost' }], id)
  }
  assert.equal(w.all('make').length + w.all('ask').length, 0)
  const talk = w.say(order({ fit: { base: 'upright' } }))
  assert.match(await until(() => w.said(talk)[0], '답'), /쓸 수 없는 도구/)
})

test('seat_try는 숫자와 그림을 함께 준다', async () => {
  const ctx = { server: { make: async () => ({ fits: true, saved: false, picture: 'AAAA' }) } } as never
  const r = await (await seat_try.open({ object: 'o', fit: { base: 'lean' } }, ctx)).run()
  assert.deepEqual(r.map(c => c.type), ['text', 'image'])
  assert.doesNotMatch(JSON.stringify(r[0]), /AAAA/)
})
