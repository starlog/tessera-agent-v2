// AI의 로그인과 연결, 사용률을 살펴 주인의 비서 창에 알린다. AI를 부르지 않으므로 토큰이 들지 않는다. 이름과 상태만 보내고 주소나 계정은 보내지 않는다
import type { Health, Link } from '../engines/types.ts'
import type { Client } from '../protocol/client.ts'
import type { Brain } from './brain.ts'
import type { History } from './history.ts'

const WEEK = 7 * 24 * 60 * 60_000, MINUTE = 60_000

export function openReport({ client, brain, own, history, log }: { client: Client; brain: Brain; own: string[]; history: History; log(...a: unknown[]): void }) {
  const mine = new Map<string, Link['state'] | 'wait'>(own.map(n => [n, 'wait'])) // mcp.json의 것은 일을 할 때 비로소 연결된다
  let health: Health | null = null, checking: Promise<void> | null = null, again = false, planned = 0, was = ''

  const list = () => [...[...mine].map(([name, state]) => ({ name, state })), ...(health?.links ?? []).map(({ name, state }) => ({ name, state }))]
  async function send(): Promise<void> {
    if (health) await client.call('tools', { login: health.login ?? 'ok', model: brain.badge(), list: list() }).catch(e => log('점검 결과를 올리지 못했습니다:', e))
  }
  async function plan(now = false): Promise<void> { // now가 아니면 1분에 한 번까지
    if (!health || (!now && Date.now() - planned < MINUTE)) return
    const { engine } = brain
    if (!engine) return
    planned = Date.now()
    const limits = health.ok && !health.login && engine.limits ? (await engine.limits()).slice(0, 6) : []
    const reset = limits.find(x => x.kind === 'week')?.reset, from = reset ? reset - WEEK : Date.now() - WEEK
    const used = history.list.filter(x => x.at >= from && x.engine === engine.name), sum = (k: 'input' | 'output') => used.reduce((n, x) => n + (x[k] || 0), 0)
    await client.call('plan', {
      state: !engine.limits ? 'local' : !health.ok || health.login ? 'login' : limits.length ? 'ok' : 'none',
      limits: limits.map(x => ({ kind: x.kind, name: x.name ?? '', pct: x.percent, reset: x.reset })), from, input: sum('input'), output: sum('output'),
    }).catch(e => log('사용량을 올리지 못했습니다:', e))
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
      for (const [state, title] of [['on', '쓸 수 있는 도구'], ['login', '로그인이 필요한 도구'], ['off', '연결하지 못한 도구'], ['wait', '일을 맡길 때 연결할 도구']] as const) {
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
    get health() { return health },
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
      const news = links.filter(l => mine.has(l.name) && mine.get(l.name) !== l.state)
      for (const l of news) mine.set(l.name, l.state)
      if (news.length) void send()
    },
  }
}
