// 게임 서버와 말한다. 주고받는 모양은 v1과 같다. 키는 여기서만 쓴다
import { setTimeout as pause } from 'node:timers/promises'
import { ServerError, type Reply, type TalkServer } from './server.ts'

/** 서버에 닿지 않았거나 답을 받지 못했다. 일이 되었는지 알 수 없다 */
export class Offline extends Error {}
/** 우리 연결이 끝났다. taken이면 같은 키로 다른 프로그램이 켜졌다 */
export class Disconnected extends ServerError {
  taken: boolean
  constructor(message: string, taken: boolean) { super(409, message); this.taken = taken }
}

export interface Message { talk: string; n: number; text: string; open?: boolean; via?: boolean; before?: string[]; event?: string; how?: string; stay?: boolean; /** event가 turn일 때 차례가 된 물건 */ object?: string; name?: string; /** usergame이면 누른 물건이 아니라 참가한 이용자의 게임의 차례다. name은 게임의 이름이다 */ game?: string; /** 주인이 붙인 그림의 번호. photo_read로 본다 */ pics?: string[]; /** 주인의 화면 언어. 한국어이면 오지 않는다. 검사는 langOf가 한다 */ lang?: unknown }
/** 주인이 반려동물에게 한 말. 답은 pet 요청으로 보낸다 */
export interface PetJob { id: string; text: string; lang?: unknown; pet?: { kind?: string; trick?: string; /** 더 배울 수 있는 재주의 수 */ room?: number } }
/** 자세 맞추기 창에서 말로 한 요청. 답은 seat 요청으로 보낸다. seat에는 지금 설정, 찾은 닿을 곳, 부품, 고를 수 있는 값이 있다 */
export interface SeatJob { id: string; text: string; lang?: unknown; seat?: unknown }
/** 서버가 막은 연결(off)을 보내더라도 읽지 않는다. 무엇을 쓸지는 이 컴퓨터에서만 정한다(policy/access.ts) */
export interface News {
  msgs: Message[]
  answers: { id: string; ok: boolean; why?: string }[]
  stops: string[]
  drops: string[]
  check?: boolean
  pets?: PetJob[]
  seats?: SeatJob[]
  link?: { n?: number }
}

export function openClient(url: URL, key: string, { slow = 1000 }: { slow?: number } = {}) {
  let run: string | null = null
  const halt = new AbortController()

  async function send(to: URL, init: RequestInit, ms: number): Promise<any> {
    let r: Response
    try {
      r = await fetch(to, { ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` }, signal: AbortSignal.any([AbortSignal.timeout(ms), halt.signal]), redirect: 'error' }) // 키를 다른 주소로 넘기지 않는다
      const o: any = await r.json().catch(e => { if (e instanceof SyntaxError) return {}; throw e })
      if (r.ok) return o
      const why = o.error || `HTTP ${r.status}`
      throw r.status === 409 ? new Disconnected(why, o.other === true) : new ServerError(r.status, why)
    } catch (e) {
      if (e instanceof ServerError) throw e
      throw new Offline((e as Error).name === 'TimeoutError' ? '게임 서버가 제때 답하지 않습니다' : '게임 서버에 닿지 않습니다')
    }
  }
  const call = (op: string, m: object = {}, ms = 30_000): Promise<Reply> =>
    send(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, run, ...m }) }, ms)

  /** 요청이 잦다고 하면 잠깐 쉬었다 다시 한다 */
  async function calm<T>(f: () => Promise<T>): Promise<T> {
    for (let i = 0; ; i++) try { return await f() } catch (e) {
      if (!(e instanceof ServerError) || e.status !== 429 || i >= 6 || /만들고/.test(e.message)) throw e
      await pause(slow * 1.5)
    }
  }
  /** 답은 연결이 잠깐 끊겨도 다시 보낸다 */
  async function sure(op: string, m: object): Promise<Reply> {
    for (let i = 0; ; i++) try { return await call(op, m) } catch (e) {
      if (e instanceof ServerError && e.status < 500 && e.status !== 429) throw e
      if (i >= 8 || halt.signal.aborted) throw e
      await pause(Math.min(30_000, slow * 2 ** i))
    }
  }

  return {
    call, sure,
    async hello(can: string[]): Promise<{ name?: string; }> {
      const hi = await call('hello', { can })
      run = String(hi.run)
      return hi
    },
    wait: (ack: object): Promise<News> => call('wait', { ack }, 60_000) as Promise<News>,
    lost(): void { run = null },
    /** 끈다고 알리고, 기다리던 것을 모두 그만둔다 */
    async bye(): Promise<void> {
      if (run) await call('bye', {}, 3000).catch(() => {})
      halt.abort()
    },
    talk(talk: string): TalkServer {
      return {
        make: (does, args, ms = 40_000) => calm(() => call('make', { talk, do: does, args }, ms)).then(r => r.result),
        upload: (kind, bytes, name, more = {}) => calm(() => send(new URL('make', url), {
          method: 'POST', body: bytes as Uint8Array<ArrayBuffer>,
          headers: { 'X-Run': run ?? '', 'X-Talk': talk, 'X-Kind': kind, 'X-Name': encodeURIComponent(name.slice(0, 200)), ...(more.part && { 'X-Part': '1' }), ...(more.replace && { 'X-Replace': encodeURIComponent(more.replace) }), ...(more.id && { 'X-Id': more.id }), ...(more.cost && { 'X-Cost': String(more.cost) }) },
        }, kind === 'tessera' ? 180_000 : 60_000)),
        async asset(file) {
          const no = () => new ServerError(404, '옷의 본을 받을 수 없습니다')
          const r = await fetch(new URL('/' + file, url), { signal: AbortSignal.timeout(30_000), redirect: 'error' }).catch(() => { throw no() }) // 누구나 받는 파일이라 키를 보내지 않는다
          if (!r.ok) throw no()
          return new Uint8Array(await r.arrayBuffer())
        },
        ask: q => calm(() => call('ask', { talk, ...q })) as Promise<{ id: string | null }>,
      }
    },
  }
}
export type Client = ReturnType<typeof openClient>
