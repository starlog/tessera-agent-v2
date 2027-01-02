// 시험에서 게임 서버 대신 쓰는 것. 진짜처럼 가져간 말을 ack가 올 때까지 다시 준다
import crypto from 'node:crypto'
import http from 'node:http'
import { setTimeout as pause } from 'node:timers/promises'

export const KEY = 'tagent_' + '0a1b2c3d'.repeat(6)

export async function fakeServer() {
  const w = {
    url: '', run: '', hellos: 0, waits: 0,
    got: [] as any[], files: [] as { kind: unknown; name: string; talk: unknown; run: unknown; bytes: Buffer }[],
    msgs: [] as any[], answers: [] as any[], stops: [] as string[], drops: [] as string[], check: false, link: null as any, pets: [] as any[], seats: [] as any[],
    memories: [] as any[], owned: undefined as any, asked: null as any,
    /** 요청을 먼저 볼 함수. [상태, 답]을 돌려주면 그것을 보낸다 */
    before: null as ((m: any) => [number, object] | 'cut' | undefined) | null,
    n: 0,
    /** 새 소식이 없을 때 붙잡아 두는 시간(ms) */
    quiet: 250,
    say(text: string, talk: string = crypto.randomUUID(), more: object = {}) { w.msgs.push({ talk, n: ++w.n, text, ...more }); return talk },
    all: (op: string, talk?: string) => w.got.filter(m => m.op === op && (talk === undefined || m.talk === talk)),
    said: (talk: string) => w.all('say', talk).map(m => m.text as string),
    close: () => { s.closeAllConnections(); return new Promise(ok => s.close(ok)) },
  }
  const news = () => ({ msgs: w.msgs, answers: w.answers, stops: w.stops, drops: w.drops, ...(w.check && { check: true }), ...(w.pets.length && { pets: w.pets }), ...(w.seats.length && { seats: w.seats }), ...(w.link && { link: w.link }) })
  const any = () => w.msgs.length + w.answers.length + w.stops.length + w.drops.length > 0 || w.check || !!w.link || w.pets.length > 0 || w.seats.length > 0

  async function reply(m: any): Promise<[number, object]> {
    if (m.op === 'hello') { w.hellos++; w.run = `run${w.hellos}`; return [200, { run: w.run, name: '달래', link: { off: [], warm: 5, n: 0 } }] }
    if (m.run !== w.run) return [409, { error: '다른 연결 프로그램이 이 키로 켜졌습니다', other: true }]
    if (m.op === 'ask') { w.asked = { id: crypto.randomUUID(), ...m }; return [200, { id: w.asked.id }] }
    if (m.op === 'make') return [200, { result: m.do === 'memories' ? { memories: w.memories, pets: w.owned } : { ok: true, do: m.do, args: m.args } }]
    if (m.op !== 'wait') return [200, {}]
    const a = m.ack ?? {}
    w.waits++
    w.msgs = w.msgs.filter(x => !(a.msgs ?? []).some(([t, n]: [string, number]) => t === x.talk && n === x.n))
    w.answers = w.answers.filter(x => !(a.asks ?? []).includes(x.id))
    w.stops = w.stops.filter(x => !(a.stops ?? []).includes(x))
    w.drops = w.drops.filter(x => !(a.drops ?? []).includes(x))
    if (a.check) w.check = false
    w.seats = w.seats.filter(x => !(a.seats ?? []).includes(x.id))
    w.pets = w.pets.filter(x => !(a.pets ?? []).includes(x.id))
    if (w.link && a.link === w.link.n) w.link = null
    for (let i = 0; i < w.quiet / 5 && !any() && m.run === w.run; i++) await pause(5)
    return m.run === w.run ? [200, news()] : [409, { error: '연결이 바뀌었습니다', other: true }]
  }
  const s = http.createServer(async (q, r) => {
    const b: Buffer[] = []
    for await (const d of q) b.push(d)
    const send = ([status, o]: [number, object]) => { r.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(o)) }
    if (q.headers.authorization !== `Bearer ${KEY}`) return send([401, { error: '모르는 키입니다' }])
    if (q.url === '/mcp/agent/make') {
      w.files.push({ kind: q.headers['x-kind'], name: decodeURIComponent(String(q.headers['x-name'])), talk: q.headers['x-talk'], run: q.headers['x-run'], bytes: Buffer.concat(b) })
      return send([200, { item: 'i1' }])
    }
    const m = JSON.parse(Buffer.concat(b).toString()), early = w.before?.(m)
    if (early === 'cut') return void q.socket.destroy()
    if (!early) w.got.push(m)
    send(early ?? await reply(m))
  })
  await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok))
  w.url = `http://127.0.0.1:${(s.address() as { port: number }).port}/`
  return w
}
