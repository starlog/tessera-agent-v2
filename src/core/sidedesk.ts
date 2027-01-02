// 비서의 대화가 아닌 짧은 세션: 반려동물에게 한 말(petdesk.ts)과 자세의 요청(seatdesk.ts). 말마다 새로 시작하고 끝나면 지운다. 비서의 대화와 기억, 다른 도구에는 닿지 않는다.
// 한 번에 하나만 하고, 새로 온 말이 앞의 말을 대신한다. 말의 내용은 기록에 적지 않는다
import { tongueOf, type Tongue } from '../aiwords.ts'
import type { Engine } from '../engines/types.ts'
import type { Client } from '../protocol/client.ts'
import { ServerError, type TalkServer } from '../protocol/server.ts'
import { langOf } from '../words.ts'
import type { History } from './history.ts'
import { promptName, type Prompts } from './prompts.ts'
import { openToolbox, type ToolboxOptions } from './toolbox.ts'

const MOST = 50_000, REST = 200 // 서버는 60초를 기다린다

export interface SideJob { id: string; text: string; lang?: unknown }

export interface SideOptions<J extends SideJob> extends Pick<ToolboxOptions, 'gate' | 'bridge' | 'files' | 'powers' | 'access' | 'reads' | 'cwd' | 'log'> {
  client: Client
  history: History
  prompts: Prompts
  /** 서버에 답하는 이름이자 도구와 지시를 고르는 이름 */
  op: 'pet' | 'seat'
  /** 기록에 적을 이름 */
  label: string
  /** AI에게 줄 글 */
  tell(j: J, to: Tongue): string
  /** 대시보드에 보일 까닭: 도구만 쓰게 할 수 없는 AI, 도구를 쓰지 않은 모델 */
  faults: { engine: string; idle: string }
  /** 주인이 대시보드에서 켜 두었는가 */
  on(): boolean
  /** 지금 쓸 AI. wait이면 비서가 일하는 동안 기다린다(같은 로컬 모델을 나눠 쓴다) */
  mind(): { engine: Engine; model: string; wait: boolean } | null
  /** 비서가 일하고 있는가 */
  busy(): boolean
  /** 마지막 일이 잘 되었는지 알린다. 대시보드에 보인다 */
  onDone(error: string): void
}

export function openSideDesk<J extends SideJob>(o: SideOptions<J>) {
  const { client, log, op } = o, seen = new Set<string>()
  let now: { id: string; halt: AbortController } | null = null, last: Promise<void> = Promise.resolve(), closed = false

  const nobody = (): never => { throw new ServerError(422, '여기서는 쓸 수 없는 도구입니다') }
  const fail = (id: string, why: string) => client.call(op, { job: id, do: 'fail', args: { why } }).catch(e => log(`${o.label}: 답을 올리지 못했습니다:`, e))

  async function work(j: J, halt: AbortController): Promise<void> {
    const { signal } = halt, from = Date.now()
    if (signal.aborted) return
    if (!o.on()) return void await fail(j.id, 'off')
    const mind = o.mind()
    if (!mind || !mind.engine.can.chat) { // 도구 상자만 쓰게 할 수 없는 AI에는 맡기지 않는다
      o.onDone(o.faults.engine)
      return void await fail(j.id, 'lost')
    }
    const { engine, model } = mind, limit = setTimeout(() => halt.abort('time'), MOST), lang = langOf(j.lang), to = tongueOf(lang)
    while (mind.wait && o.busy() && !signal.aborted) await new Promise(ok => setTimeout(ok, REST))
    let answered = false, begun = false, tools = 0, error = ''
    const used: { input: number; output: number; cached?: number } = { input: 0, output: 0 }
    if (!signal.aborted) {
      begun = true
      const server: TalkServer = {
        async make(_, args) { const r = await client.call(op, { job: j.id, do: 'done', args }); answered = true; return r.result },
        upload: nobody, asset: nobody, ask: nobody,
      }
      const box = openToolbox({ talk: `${op}-${j.id}`, server, gate: o.gate, bridge: o.bridge, files: o.files, powers: o.powers, access: o.access, reads: o.reads, cwd: o.cwd, log })
      box.begin({ mode: op, signal, images: false, files: false, lang: () => lang, onCall: () => { tools++ } })
      try {
        const r = await engine.run({
          text: o.tell(j, to),
          system: o.prompts.text(promptName(op, to)), lang: to, cwd: o.cwd, mode: 'chat', tools: box.tools, signal, onMore() {},
        }, {
          step() {}, note() {},
          usage(u) { used.input += u.input; used.output += u.output; if (u.cached !== undefined) used.cached = (used.cached ?? 0) + u.cached },
          approve: async () => ({ ok: false }),
        })
        error = r.error ?? ''
        if (r.session) await engine.forget?.(r.session)
      } catch (e) { error = e instanceof Error ? e.message : String(e) }
      box.end()
      box.close()
    }
    clearTimeout(limit)
    const sec = Math.round((Date.now() - from) / 1000), late = signal.reason === 'time', end = answered ? 'done' : late ? 'time' : signal.aborted ? 'stop' : 'error'
    log(`${o.label}: ${end} · ${sec}초`)
    o.history.add({ at: from, talk: '', end, sec, tools, ...used, engine: engine.name, ...(model && { model }), [op]: true })
    if (answered) return o.onDone('')
    if (signal.aborted && !late) return // 새로 한 말이 대신했거나 연결이 끊겼다. 서버도 이미 안다
    o.onDone(late ? '' : error || o.faults.idle)
    await fail(j.id, late ? (begun ? 'late' : 'busy') : 'lost')
  }

  function stop(): void { now?.halt.abort('stop'); now = null }
  return {
    /** 한 번에 하나만 한다. 새로 한 말이 앞의 말을 대신한다 */
    take(j: J): void {
      if (closed || typeof j?.id !== 'string' || typeof j.text !== 'string' || seen.has(j.id)) return
      seen.add(j.id)
      if (seen.size > 500) seen.delete(seen.values().next().value!)
      stop()
      const halt = new AbortController(), mine = now = { id: j.id, halt }
      last = last.then(() => work(j, halt)).catch(e => { log('오류:', e) }).finally(() => { if (now === mine) now = null })
    },
    async stopAll(): Promise<void> { stop(); await last },
    async close(): Promise<void> { closed = true; stop(); await last },
  }
}
export type SideDesk<J extends SideJob> = ReturnType<typeof openSideDesk<J>>
