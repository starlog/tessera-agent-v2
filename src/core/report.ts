// AI의 로그인과 연결, 사용률을 살핀다. AI를 부르지 않으므로 토큰이 들지 않는다. 게임에는 로그인, 모델, 접근 수준만 알린다. 어떤 연결이 있는지와 사용률은 이 컴퓨터의 대시보드에만 보인다
import type { Health, Link } from '../engines/types.ts'
import type { Access } from '../policy/access.ts'
import type { Client } from '../protocol/client.ts'
import type { Brain } from './brain.ts'
import type { History } from './history.ts'

/** state: ok 읽었다, local 사용률이 없는 AI, login 구독으로 로그인하지 않았다, none 읽지 못했다. input과 output은 이번 주에 비서가 쓴 토큰 */
export interface Usage { at: number; state: 'ok' | 'local' | 'login' | 'none'; limits: { kind: string; name: string; percent: number; reset: number }[]; input: number; output: number }

const WEEK = 7 * 24 * 60 * 60_000, MINUTE = 60_000

export function openReport({ client, brain, own, access, history, log }: { client: Client; brain: Brain; own: string[]; access(): Access; history: History; log(...a: unknown[]): void }) {
  const mine = new Map<string, Link['state'] | 'wait'>(own.map(n => [n, 'wait'])) // mcp.json의 것은 일을 할 때 비로소 연결된다
  let usage: Usage | null = null, health: Health | null = null, checking: Promise<void> | null = null, again = false, planned = 0, was = ''

  const list = () => [...[...mine].map(([name, state]) => ({ name, state })), ...(health?.links ?? []).map(({ name, state }) => ({ name, state }))]
  async function send(): Promise<void> {
    if (health) await client.call('tools', { login: health.login ?? 'ok', model: brain.badge(), level: access().level, list: [] }).catch(e => log('점검 결과를 올리지 못했습니다:', e))
  }
  async function plan(now = false): Promise<void> { // now가 아니면 1분에 한 번까지
    if (!health || (!now && Date.now() - planned < MINUTE)) return
    const { engine } = brain
    if (!engine) return
    planned = Date.now()
    const limits = health.ok && !health.login && engine.limits ? (await engine.limits()).slice(0, 6) : []
    const reset = limits.find(x => x.kind === 'week')?.reset, from = reset ? reset - WEEK : Date.now() - WEEK
    const used = history.list.filter(x => x.at >= from && x.engine === engine.name), sum = (k: 'input' | 'output') => used.reduce((n, x) => n + (x[k] || 0), 0)
    if (brain.engine !== engine) return // 읽는 사이에 다른 AI로 바꿨다
    usage = {
      at: Date.now(), state: !engine.limits ? 'local' : !health.ok || health.login ? 'login' : limits.length ? 'ok' : 'none',
      limits: limits.map(x => ({ kind: x.kind, name: x.name ?? '', percent: x.percent, reset: x.reset })), input: sum('input'), output: sum('output'),
    }
  }
  async function look(): Promise<void> {
    const { engine } = brain
    if (!engine) return
    const found = await engine.check().catch((e): Health => ({ ok: false, why: e instanceof Error ? e.message : String(e) }))
    if (brain.engine !== engine) { again = true; return } // 살피는 사이에 다른 AI로 바꿨다
    health = found
    const now = JSON.stringify([health, list()])
    if (now !== was) {
      if (health.why) log(`확인하세요: ${health.why}`)
      for (const [state, title] of [['on', '연결된 도구'], ['login', '로그인이 필요한 도구'], ['off', '연결하지 못한 도구'], ['wait', '일을 맡길 때 연결할 도구']] as const) {
        const names = list().filter(x => x.state === state).map(x => x.name)
        if (names.length) log(`${title}: ${names.join(', ')}`)
      }
    }
    was = now
    await send()
    await plan(true)
  }
  return {
    list,
    names: () => list().map(x => x.name),
    /** AI의 계정에 이어진 연결 */
    account: () => (health?.links ?? []).map(x => x.name),
    /** 접근 수준이 바뀐 것을 게임에 알린다 */
    tell: send,
    get health() { return health },
    get usage() { return usage },
    plan: () => { plan().catch(e => log('사용량을 읽지 못했습니다:', e)) },
    /** 살피는 중에 또 부르면 끝난 뒤 한 번 더 한다 */
    check(): Promise<void> {
      if (checking) { again = true; return checking }
      return checking = (async () => {
        do { again = false; await look() } while (again)
      })().catch(e => log('점검하지 못했습니다:', e)).finally(() => { checking = null })
    },
    /** 일을 하며 알게 된 연결의 상태 */
    learn(links: Link[]): void {
      for (const l of links) if (mine.has(l.name)) mine.set(l.name, l.state)
    },
  }
}
