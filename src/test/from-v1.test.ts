// v1의 자료를 처음 켤 때 복사해 온다. v1의 파일은 바뀌지 않아야 한다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { copyFromV1 } from '../core/from-v1.ts'
import { daysOf, openHistory } from '../core/history.ts'
import { openTalks } from '../core/talks.ts'
import { openTalks as localTalks } from '../engines/local/talks.ts'
import { openPowers } from '../policy/powers.ts'
import { ownerOnly, tempDir } from './fake-program.ts'

const SAID = [{ role: 'user', content: [{ type: 'text', text: '상자' }] }]
function v1(t: TestContext) {
  const root = tempDir('v1'), old = path.join(root, '.tessera'), data = path.join(old, 'v2'), out: string[] = []
  fs.mkdirSync(path.join(old, 'talks'), { recursive: true })
  const put = (f: string, v: unknown) => fs.writeFileSync(path.join(old, f), typeof v === 'string' ? v : JSON.stringify(v))
  put('sessions.json', { a: { id: 'claude-a', left: '하던 말' }, chat: { id: 'claude-c', at: 5 }, empty: {}, '../밖': { id: 'x' } })
  put('talks/a.json', { n: 3, turns: [{ n: 2, by: 'local', asked: '벽', answer: '했어요' }, { n: 3, by: 'claude', asked: '문', answer: '달았어요' }, '깨진 줄'], seen: { claude: 3, local: 2 }, messages: [] })
  put('talks/b.json', { n: 1, turns: [{ n: 1, by: 'local', asked: '상자', answer: '네' }], seen: { local: 1 }, messages: SAID })
  put('powers.json', { [root]: ['write'] })
  put('history.json', [{ at: Date.now() - 1000, talk: 'a', end: 'done', sec: 1, tools: 2, input: 3, output: 4, model: 'claude · opus' }, { at: Date.now(), talk: 'b', end: 'error', sec: 1, tools: 0, input: 0, output: 0, model: 'LM Studio · x' }, { model: '모름' }])
  const files = () => fs.readdirSync(old, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !f.parentPath.startsWith(data)).map(f => { const p = path.join(f.parentPath, f.name); return [p, fs.readFileSync(p, 'utf8'), fs.statSync(p).mtimeMs] }).sort()
  return { root, old, data, out, put, files, copy: () => copyFromV1(old, data, (...a) => { out.push(a.join(' ')) }) }
}

test('v1의 세션, 끝내지 못한 말, 지난 이야기, 권한, 일한 기록을 옮기고 v1의 파일은 그대로 둔다', t => {
  const x = v1(t), before = x.files()
  x.copy()
  assert.deepEqual(x.files(), before)
  const talks = openTalks(path.join(x.data, 'talks')), a = talks.get('a')
  assert.deepEqual([a.sessions, a.left, a.n], [{ claude: 'claude-a' }, '하던 말', 3])
  assert.equal(talks.missed('a', 'claude'), '')
  assert.match(talks.missed('a', 'lmstudio'), /^\(이 대화에서[^]*주인: 문\n비서: 달았어요\)\n\n$/) // 로컬 모델이 나눈 말은 어느 쪽으로 켜도 되풀이해 알리지 않는다
  assert.deepEqual(talks.get('chat'), { sessions: { claude: 'claude-c' }, at: 5, n: 0, turns: [], seen: {} })
  for (const k of ['ollama', 'lmstudio']) assert.deepEqual(localTalks(path.join(x.data, 'engines', k)).read(talks.get('b').sessions[k]!), SAID)
  assert.match(talks.missed('b', 'claude'), /주인: 상자/)
  assert.deepEqual(fs.readdirSync(path.join(x.data, 'talks')).sort(), ['a.json', 'b.json', 'chat.json'])
  assert.deepEqual(openHistory(path.join(x.data, 'history.json')).list.map(h => [h.engine, h.end, h.model]), [['claude', 'done', 'opus'], ['lmstudio', 'error', 'x']])
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(x.data, 'powers.json'), 'utf8')), { [x.root]: ['write'] })
  for (const f of ['talks/a.json', 'powers.json', 'history.json']) ownerOnly(fs.statSync(path.join(x.data, f)).mode)
  assert.match(x.out.join(), /기록 1개는 어느 AI의 것인지/)
  assert.match(x.out.join(), /대화 3개, 권한을 준 폴더 1개, 일한 기록 2개/)
})

test('한 번만 옮긴다. v2에서 지운 대화가 돌아오지 않고, 이어 간 것과 새로 정한 권한을 덮지 않는다', t => {
  const x = v1(t)
  fs.mkdirSync(path.join(x.data, 'talks'), { recursive: true })
  fs.writeFileSync(path.join(x.data, 'talks/a.json'), '{"n":9}')
  fs.writeFileSync(path.join(x.data, 'powers.json'), '{}')
  x.copy()
  assert.equal(fs.readFileSync(path.join(x.data, 'talks/a.json'), 'utf8'), '{"n":9}')
  assert.equal(fs.readFileSync(path.join(x.data, 'powers.json'), 'utf8'), '{}')
  openTalks(path.join(x.data, 'talks')).drop('b')
  x.copy()
  assert.ok(!fs.existsSync(path.join(x.data, 'talks/b.json')))
})

test('며칠의 합계는 일이 많아도 빠짐없이 센다', () => {
  const now = new Date(2026, 0, 3, 12), row = (d: number, h: number, end = 'done') => ({ at: new Date(2026, 0, d, h).getTime(), talk: 'a', end, sec: 2, tools: 0, input: 3, output: 1, engine: 'claude' })
  const days = daysOf([row(1, 23), row(2, 0), row(2, 23, 'error'), ...Array.from({ length: 1500 }, () => row(3, 9))], 2, now)
  assert.deepEqual(days.map(d => [d.jobs, d.done, d.errors, d.sec, d.input, d.output]), [[2, 1, 1, 4, 6, 2], [1500, 1500, 0, 3000, 4500, 1500]])
  assert.equal('cached' in days[1]!, false, '캐시를 모르면 0%라고 하지 않는다')
  assert.equal(daysOf([row(3, 9), { ...row(3, 9), input: 100, cached: 90 }, { ...row(3, 9), input: 100, cached: 0 }], 1, now)[0]!.cached, 0.45, '아는 일만 센다')
})

test('도중에 꺼졌으면 이어서 옮기고, 기록이 두 번 쌓이지 않는다', t => {
  const x = v1(t)
  x.copy()
  fs.rmSync(path.join(x.data, 'from-v1.json'))
  fs.rmSync(path.join(x.data, 'talks/b.json'))
  x.copy()
  assert.ok(fs.existsSync(path.join(x.data, 'talks/b.json')))
  assert.equal(openHistory(path.join(x.data, 'history.json')).list.length, 2)
})

test('깨진 파일은 알리고 나머지를 옮긴다. v1을 쓰지 않았으면 말없이 지나간다', t => {
  const x = v1(t)
  x.put('sessions.json', '{깨짐')
  x.put('powers.json', '[1]')
  x.copy()
  assert.match(x.out.join(), /sessions\.json을 읽을 수 없어/)
  assert.ok(fs.existsSync(path.join(x.data, 'talks/b.json')))
  const out: string[] = [], empty = path.join(x.root, '새로')
  copyFromV1(empty, path.join(empty, 'v2'), (...a) => { out.push(a.join()) })
  assert.deepEqual(out, [])
})

test('옮겨 온 권한이라도 비서의 프로그램이나 설정과 겹치는 폴더는 열지 않는다', t => {
  const { root } = v1(t), at = (n: string) => { const d = path.join(root, n); fs.mkdirSync(d, { recursive: true }); return d }
  const ok = at('work'), up = at('src'), own = at('src/agent'), inner = at('src/agent/core'), conf = at('conf'), settings = path.join(conf, 'settings.json'), store = path.join(root, 'p.json')
  const L = [ok, up, own, inner, conf]
  fs.writeFileSync(settings, JSON.stringify({ permissions: { additionalDirectories: L } }))
  fs.writeFileSync(store, JSON.stringify(Object.fromEntries(L.map(f => [f, ['write', 'run']]))))
  assert.deepEqual(openPowers(settings, store, [own, settings], () => false)().folders.filter(x => x.can.length), [{ path: ok, can: ['write', 'run'], ask: [] }])
})
