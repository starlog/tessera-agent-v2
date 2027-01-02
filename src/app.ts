// 조각을 이어 비서를 켠다: 설정 → 엔진 → 대기열 → 서버의 소식을 기다리기
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, type Config } from './config.ts'
import { openBrain } from './core/brain.ts'
import { openBridge } from './core/bridge.ts'
import { openDesk } from './core/desk.ts'
import { copyFromV1 } from './core/from-v1.ts'
import { daysOf, openHistory } from './core/history.ts'
import { TONGUES } from './aiwords.ts'
import { openPetDesk } from './core/petdesk.ts'
import { openSeatDesk } from './core/seatdesk.ts'
import { openPetMind } from './core/petmind.ts'
import { openPrompts } from './core/prompts.ts'
import { openReport } from './core/report.ts'
import { openTalks } from './core/talks.ts'
import { openDashboard } from './dashboard/server.ts'
import { engines } from './engines/index.ts'
import { openFiles } from './files.ts'
import { BadAccess, covers, openAccess, tellAccess } from './policy/access.ts'
import { openApprovals } from './policy/approvals.ts'
import { openAsks } from './policy/asks.ts'
import { openFolders } from './policy/folders.ts'
import { openGate } from './policy/gate.ts'
import { openPowers } from './policy/powers.ts'
import { readRules } from './policy/read-rules.ts'
import { redact } from './policy/redact.ts'
import { Disconnected, openClient } from './protocol/client.ts'
import { ServerError } from './protocol/server.ts'
import { say, type Lang } from './words.ts'

const CHECK = 30 * 60_000, SLOWEST = 60_000, LINES = 200

export interface App {
  /** 스스로 끝났을 때의 종료 코드. 3은 같은 키로 다른 프로그램이 켜진 것이다 */
  done: Promise<number>
  close(): Promise<void>
  /** 열려 있는 대시보드의 포트 */
  port: number | null
}

/** slow: 다시 해 볼 때 쉬는 시간(ms). 시험에서 줄인다 */
export async function openApp(conf: Config, print: (line: string) => void, { slow = 1000 }: { slow?: number } = {}): Promise<App> {
  const lines: string[] = []
  function log(...a: unknown[]): void {
    const s = `${new Date().toLocaleString('sv')} ${redact(a.map(x => (x instanceof Error ? x.message : String(x))).join(' '))}`
    if (lines.push(s) > LINES) lines.shift()
    print(s)
  }
  log(`일하는 폴더: ${conf.cwd}`)
  copyFromV1(path.dirname(conf.data), conf.data, log)
  const permissions = () => JSON.parse(fs.readFileSync(conf.settings, 'utf8')).permissions, reads = () => readRules(permissions())
  const brain = openBrain({ kinds: engines, file: path.join(conf.data, 'engine.json'), first: conf, home: name => ({ dir: path.join(conf.data, 'engines', name), settings: conf.settings }) }), bridge = await openBridge(), client = openClient(conf.url, conf.key, { slow })
  // 반려동물의 AI. 폴더와 고른 값이 따로라서 비서와 다른 AI, 모델, 주소를 쓸 수 있다. 비서의 토큰은 옮겨 오지 않는다
  const petBrain = openBrain({ kinds: engines, file: path.join(conf.data, 'pet-engine.json'), first: { engine: '', options: conf.options.bin === undefined ? {} : { bin: conf.options.bin } }, home: name => ({ dir: path.join(conf.data, 'engines', `pet-${name}`), settings: conf.settings }) })
  const petMind = openPetMind({ file: path.join(conf.data, 'pet.json'), brain, own: petBrain, log }), brainOf = (who: unknown) => (who === 'pet' ? petBrain : brain)
  const own = [ROOT, conf.settings, conf.cwd], store = path.join(conf.data, 'powers.json')
  const access = openAccess(path.join(conf.data, 'access.json')), careful = () => access.view().files !== 'allow'
  const powers = openPowers(conf.settings, store, own, careful), folders = openFolders({ settings: conf.settings, store, cwd: conf.cwd, own, careful })
  const files = openFiles({ powers, trash: path.join(conf.data, 'trash'), secret: [fs.realpathSync.native(path.dirname(conf.data))] })
  log(`접근 수준: ${access.now().level === 'custom' ? '맞춤' : '기본(세계의 도구만)'}`)
  const approvals = openApprovals(), asks = openAsks({ log }), history = openHistory(path.join(conf.data, 'history.json')), talks = openTalks(path.join(conf.data, 'talks'))
  const report = openReport({ client, brain, own: Object.keys(conf.servers), access: access.now, history, log })
  const gate = openGate({ approvals, asks, permissions, cwd: conf.cwd, access: access.now, connections: report.names, powers })
  const prompts = openPrompts(path.join(conf.data, 'prompts.json'))

  const desk = openDesk({
    client, brain, talks, history, bridge, gate, approvals, asks, files, powers, access: access.now, reads, log,
    cwd: conf.cwd, most: conf.most, time: conf.time, prompts,
    links: () => ({ servers: conf.servers, account: report.account() }), onLinks: report.learn, onDone: report.plan,
  })

  const pets = openPetDesk({ client, history, prompts, bridge, gate, files, powers, access: access.now, reads, cwd: conf.cwd, log, on: petMind.on, mind: petMind.mind, busy: () => desk.state().tasks.length > 0, onDone(error) { petMind.done(error); report.plan() } })

  // 자세의 요청은 비서의 AI가 듣는다. 이 컴퓨터의 모델이면 비서가 일하는 동안 기다린다
  const seats = openSeatDesk({ client, history, prompts, bridge, gate, files, powers, access: access.now, reads, cwd: conf.cwd, log, busy: () => desk.state().tasks.length > 0, mind: () => brain.engine && { engine: brain.engine, model: brain.model(), wait: !brain.engine.limits } })

  // ---------- 대시보드 ----------
  const wire = { on: false, error: '' }
  const petView = (lang: Lang) => { const { on, same, health, fault } = petMind.view(); return { on, same, ai: petBrain.view(lang), health: health && { ok: health.ok, why: say(lang, health.why ?? '') }, fault: redact(say(lang, fault)) } }
  const dashboard = conf.port === null ? { port: null, async close() {} } : await openDashboard({
    port: conf.port, log, watch: asks.watch,
    state(lang) {
      const { queued, tasks } = desk.state(), read = folders.view()
      return {
        origin: conf.url.origin, link: { ...wire, error: say(lang, wire.error) }, uptime: process.uptime(), ai: brain.view(lang), health: report.health && { ok: report.health.ok, why: say(lang, report.health.why ?? '') }, links: report.list(), usage: report.usage, access: access.view(), asks: asks.list(),
        folders: read.error ? { error: say(lang, read.error) } : read, queued, tasks: tasks.map(t => ({ ...t, step: redact(say(lang, t.step)) })), pet: petView(lang), history: history.list.slice(-30), days: daysOf(history.list), lines,
      }
    },
    actions: {
      async save(a) {
        if (a.who === 'pet') return void await petMind.save(a.engine, a.options)
        await brain.save(a.engine, a.options); log(`AI를 바꿨습니다: ${brain.title()} · ${brain.model() || '기본 모델'}`)
        void report.check()
      },
      /** 반려동물이 AI를 쓰게 할지 */
      pet(a) { petMind.turn(a.on) },
      models: async (a, lang) => ({ models: (await brainOf(a.who).models(a.engine, a.options)).map(m => ({ ...m, name: say(lang, m.name), ...(m.about && { about: m.about.split(' · ').map(s => say(lang, s)).join(' · ') }), ...(m.warn && { warn: say(lang, m.warn) }) })) }),
      press: async (a, lang) => ({ said: say(lang, await brainOf(a.who).press(a.engine, a.id, a.options)) }),
      folders(a) {
        const r = folders.save(a), name = { write: '쓰기', delete: '지우기', run: '실행하기' }
        log(`비서가 쓸 폴더를 바꿨습니다: ${r.folders.map(x => `${x.path}(${[...(x.flat ? ['하위 폴더 빼고'] : []), `읽기${x.ask.includes('read') ? '(묻기)' : ''}`, ...x.can.map(k => name[k] + ((k === 'run' ? !x.autoRun : x.ask.includes(k)) ? '(묻기)' : ''))].join(', ')})`).join(', ') || '없음'}. 막은 경로 ${r.blocks.length}개`)
        return { rev: r.rev }
      },
      access(a) {
        const was = access.now(), saved = access.save(a), now = access.now(), use = Object.keys(saved.links).filter(k => saved.links[k]!.read !== 'off' || saved.links[k]!.write !== 'off')
        log(now.level === 'custom' ? `접근 수준을 바꿨습니다: 맞춤. 파일 ${now.files}, 웹 검색 ${now.search}, 웹 페이지 ${now.fetch}, 연결 ${use.join(', ') || '없음'}` : '접근 수준을 바꿨습니다: 기본(세계의 도구만)')
        if (!covers(now, was) || (was.files === 'allow' && now.files === 'ask')) desk.stopWork() // 하던 일은 앞의 수준으로 켜져 있다
        void report.tell()
      },
      /** 길어서 상태에 넣지 않고 화면이 따로 묻는다. added: 비서 창의 지시 뒤에 저절로 붙는 접근 수준과 엔진의 글 */
      prompts: () => ({ ...prompts.view(), added: Object.fromEntries(TONGUES.map(to => [to, [tellAccess(access.now(), to).trim(), brain.engine?.adds?.(to)].filter(Boolean).join('\n\n')])) }),
      prompt(a) {
        const k = prompts.save(a.name, a.text)
        log(`비서에게 주는 지시를 ${prompts.mark(k) ? '고쳤습니다' : '기본값으로 돌렸습니다'}: ${{ work: '비서 창', chat: '채팅', game: '놀이의 차례', pet: '반려동물' }[k.replace('.en', '')]}${k.endsWith('.en') ? '(영어)' : ''}`)
      },
      answer(a) { if (!asks.answer(a.id, a.ok)) throw new BadAccess('이미 끝난 요청입니다') },
      check: async () => { await Promise.all([report.check(), petMind.check()]) },
      stop(a) { if (typeof a.talk === 'string' && desk.has(a.talk)) desk.stop(a.talk, 'stop') },
    },
  })

  asks.serve(dashboard.port !== null)

  // ---------- 서버의 소식 기다리기 ----------
  const leaving = new AbortController()
  const rest = (ms: number) => new Promise<void>(ok => {
    const end = () => { clearTimeout(t); leaving.signal.removeEventListener('abort', end); ok() }, t = setTimeout(end, ms)
    leaving.signal.addEventListener('abort', end, { once: true })
  })
  async function listen(): Promise<number> {
    if (!brain.engine) {
      const how = '쓸 AI를 고르지 않아 아직 연결하지 않았습니다'
      if (dashboard.port === null) { log(`${how}. .env에 ENGINE을 적으세요. 고를 수 있는 것: ${Object.keys(engines).join(', ')}`); return 1 }
      wire.error = how
      log(`${how}. 대시보드에서 고르세요`)
      await Promise.race([brain.picked, new Promise(ok => leaving.signal.addEventListener('abort', ok, { once: true }))])
    }
    // link: 옛 서버는 켜 둘 시간을 보내고 받았다고 할 때까지 되풀이한다. 받았다고만 하고 쓰지 않는다
    const can = ['chat', 'pre', 'event', 'cue', 'link', 'access', 'pics', 'turn', 'gameturn', 'pet', 'seat'], seen = new Set<string>() // 채팅에서 쓸 수 없는 AI면 desk가 까닭을 답한다. AI는 도중에 바뀔 수 있다
    let on = false, ack: object = {}, wait = slow
    while (!leaving.signal.aborted) try {
      if (!on) {
        const hi = await client.hello(can)
        await Promise.all([desk.stopAll(), pets.stopAll(), seats.stopAll()])
        seen.clear() // 하던 일을 모두 그만두었으니, 서버가 다시 주는 말은 새로 한다
        ack = {}
        on = true
        wire.on = true // 첫 소식은 한참 뒤에 올 수 있다
        wire.error = ''
        log(`연결했습니다: ${conf.url.origin} · ${brain.title()}`)
        void report.check()
        void petMind.check()
      }
      const r = await client.wait(ack)
      wait = slow
      wire.on = true
      wire.error = ''
      // 받은 것은 다음 요청에서 받았다고 알린다. 답이 도중에 사라져도 서버가 다시 준다
      ack = { msgs: r.msgs.map(m => [m.talk, m.n]), asks: r.answers.map(a => a.id), stops: r.stops, drops: r.drops, check: r.check === true, ...(r.pets?.length && { pets: r.pets.map(j => j.id) }), ...(r.seats?.length && { seats: r.seats.map(j => j.id) }), ...(r.link && { link: r.link.n }) }
      if (r.check) void report.check()
      for (const id of r.drops) desk.stop(id, 'drop')
      for (const id of r.stops) desk.stop(id, 'stop')
      for (const a of r.answers) approvals.answer(a)
      for (const j of r.pets ?? []) pets.take(j)
      for (const j of r.seats ?? []) seats.take(j)
      for (const m of r.msgs) {
        const k = `${m.talk}:${m.n}`
        if (seen.has(k)) continue
        seen.add(k)
        if (seen.size > 2000) seen.delete(seen.values().next().value!)
        desk.take(m)
      }
    } catch (e) {
      if (leaving.signal.aborted) break
      wire.on = false
      wire.error = (e as Error).message
      if (e instanceof Disconnected && on) {
        log(e.message)
        on = false
        client.lost()
        await Promise.all([desk.stopAll(), pets.stopAll(), seats.stopAll()])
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
    await dashboard.close()
    await Promise.all([desk.close(), pets.close(), seats.close()])
    await client.bye()
    await Promise.all([brain.close(), petBrain.close()])
    await bridge.close()
  })())
  const done = listen().then(async code => { await close(); return code })
  return { done, port: dashboard.port, close: async () => { await close(); await done } }
}
