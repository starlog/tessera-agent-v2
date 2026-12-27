// 조각을 이어 비서를 켠다: 설정 → 엔진 → 대기열 → 서버의 소식을 기다리기
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, type Config } from './config.ts'
import { openBridge } from './core/bridge.ts'
import { openDesk } from './core/desk.ts'
import { copyFromV1 } from './core/from-v1.ts'
import { openHistory } from './core/history.ts'
import { openReport } from './core/report.ts'
import { openTalks } from './core/talks.ts'
import { engines, openEngine } from './engines/index.ts'
import { openFiles } from './files.ts'
import { openApprovals } from './policy/approvals.ts'
import { openGate } from './policy/gate.ts'
import { openPowers } from './policy/powers.ts'
import { readRules } from './policy/read-rules.ts'
import { Disconnected, openClient, type LinkSettings } from './protocol/client.ts'
import { ServerError } from './protocol/server.ts'

const CHECK = 30 * 60_000, SLOWEST = 60_000
const prompt = (name: string) => fs.readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), 'utf8')

export interface App {
  /** 스스로 끝났을 때의 종료 코드. 3은 같은 키로 다른 프로그램이 켜진 것이다 */
  done: Promise<number>
  close(): Promise<void>
}

/** slow: 다시 해 볼 때 쉬는 시간(ms). 시험에서 줄인다 */
export async function openApp(conf: Config, log: (...a: unknown[]) => void, { slow = 1000 }: { slow?: number } = {}): Promise<App> {
  copyFromV1(path.dirname(conf.data), conf.data, log)
  const permissions = () => JSON.parse(fs.readFileSync(conf.settings, 'utf8')).permissions, reads = () => readRules(permissions())
  const home = (name: string) => ({ dir: path.join(conf.data, 'engines', name), settings: conf.settings, options: name === conf.engine ? conf.options : {} })
  const engine = openEngine(conf.engine, home(conf.engine)), bridge = await openBridge(), client = openClient(conf.url, conf.key, { slow })
  const powers = openPowers(conf.settings, path.join(conf.data, 'powers.json'), [ROOT, conf.settings, conf.cwd]), files = openFiles({ powers, trash: path.join(conf.data, 'trash'), secret: [fs.realpathSync.native(path.dirname(conf.data))] })
  const approvals = openApprovals(), history = openHistory(path.join(conf.data, 'history.json')), talks = openTalks(path.join(conf.data, 'talks'))
  const report = openReport({ client, engine, model: String(conf.options.model ?? ''), own: Object.keys(conf.servers), history, log })
  const gate = openGate({ approvals, permissions, cwd: conf.cwd, connections: report.names })
  let off: string[] = []

  const desk = openDesk({
    client, engine, talks, history, bridge, gate, approvals, files, powers, reads, log,
    cwd: conf.cwd, most: conf.most, time: conf.time, prompts: { work: prompt('work'), chat: prompt('chat') },
    links: () => ({ servers: conf.servers, off }), onLinks: report.learn, onDone: report.plan,
    async forget(sessions) {
      for (const [name, session] of Object.entries(sessions)) {
        if (name === engine.name) await engine.forget?.(session)
        else if (Object.hasOwn(engines, name)) { // 전에 쓰던 엔진이 남긴 것도 지운다
          const old = openEngine(name, home(name))
          await old.forget?.(session)
          await old.close?.()
        }
      }
    },
  })

  /** 주인이 비서 창에서 정한 것: 막은 연결과, 답한 뒤 AI를 켜 두는 시간(분) */
  function adopt(link: LinkSettings | undefined): void {
    if (!link) return
    const next = Array.isArray(link.off) ? link.off.filter(x => typeof x === 'string') : [], warm = Number.isFinite(link.warm) ? Number(link.warm) : 5
    if (JSON.stringify([next, warm]) === JSON.stringify([off, conf.options.warm])) return
    off = next
    conf.options.warm = warm
    log(`비서 설정: 막은 연결 ${off.join(', ') || '없음'} · 답한 뒤 ${warm}분 켜 두기`)
  }

  // ---------- 서버의 소식 기다리기 ----------
  const leaving = new AbortController()
  const rest = (ms: number) => new Promise<void>(ok => {
    const end = () => { clearTimeout(t); leaving.signal.removeEventListener('abort', end); ok() }, t = setTimeout(end, ms)
    leaving.signal.addEventListener('abort', end, { once: true })
  })
  async function listen(): Promise<number> {
    const can = [...(engine.can.chat ? ['chat'] : []), 'pre', 'event', 'cue', 'link'], seen = new Set<string>()
    let on = false, ack: object = {}, wait = slow
    while (!leaving.signal.aborted) try {
      if (!on) {
        const hi = await client.hello(can)
        await desk.stopAll()
        seen.clear() // 하던 일을 모두 그만두었으니, 서버가 다시 주는 말은 새로 한다
        ack = {}
        adopt(hi.link)
        on = true
        log(`연결했습니다: ${conf.url.origin} · ${engine.name}`)
        void report.check()
      }
      const r = await client.wait(ack)
      wait = slow
      adopt(r.link)
      // 받은 것은 다음 요청에서 받았다고 알린다. 답이 도중에 사라져도 서버가 다시 준다
      ack = { msgs: r.msgs.map(m => [m.talk, m.n]), asks: r.answers.map(a => a.id), stops: r.stops, drops: r.drops, check: r.check === true, ...(r.link && { link: r.link.n }) }
      if (r.check) void report.check()
      for (const id of r.drops) desk.stop(id, 'drop')
      for (const id of r.stops) desk.stop(id, 'stop')
      for (const a of r.answers) approvals.answer(a)
      for (const m of r.msgs) {
        const k = `${m.talk}:${m.n}`
        if (seen.has(k)) continue
        seen.add(k)
        if (seen.size > 2000) seen.delete(seen.values().next().value!)
        desk.take(m)
      }
    } catch (e) {
      if (leaving.signal.aborted) break
      if (e instanceof Disconnected && on) {
        log(e.message)
        on = false
        client.lost()
        await desk.stopAll()
        if (e.taken) { log('같은 키로 다른 연결 프로그램이 켜진 것 같습니다. 한곳에서만 켜 주세요'); return 3 }
      } else if (e instanceof ServerError && (e.status === 401 || e.status === 403)) {
        wait = SLOWEST
        log(`들어갈 수 없습니다. .env의 키를 확인하세요: ${e.message}`)
      } else log(`연결하지 못했습니다. ${wait / 1000}초 뒤에 다시 합니다:`, e)
      await rest(wait)
      wait = Math.min(SLOWEST, wait * 2)
    }
    return 0
  }

  const timer = setInterval(() => { void report.check() }, CHECK)
  timer.unref()
  let closing: Promise<void> | null = null
  const close = () => (closing ??= (async () => {
    leaving.abort()
    clearInterval(timer)
    await desk.close()
    await client.bye()
    await engine.close?.()
    await bridge.close()
  })())
  const done = listen().then(async code => { await close(); return code })
  return { done, close: async () => { await close(); await done } }
}
