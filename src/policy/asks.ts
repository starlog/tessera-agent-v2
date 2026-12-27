// 세계 밖의 일(이 컴퓨터의 파일, 웹, 연결한 도구)을 이 컴퓨터의 대시보드에서 묻는다.
// 게임 서버를 거치지 않으므로 서버가 보낸 승인으로는 답이 되지 않는다. 보내지도 않는다
import { randomUUID } from 'node:crypto'

export interface LocalAsk { id: string; talk: string; tool: string; detail: string; at: number; until: number }
const MOST = 20

export function openAsks({ wait = 15 * 60_000, log = () => {} }: { wait?: number; log?(...a: unknown[]): void } = {}) {
  const waits = new Map<string, LocalAsk & { done(ok: boolean, why: string): void }>(), eyes = new Set<() => void>()
  let on = false
  const tell = () => { for (const f of eyes) f() }
  return {
    /** 대시보드가 열려 있는가. 닫혀 있으면 물을 곳이 없으므로 거절한다 */
    serve(open: boolean): void { on = open },
    /** 답을 누를 때까지 기다린다. 일이 끝나거나 시간이 지나면 거절로 본다 */
    ask(q: { talk: string; tool: string; detail: string }, signal: AbortSignal): Promise<{ ok: boolean; why: string }> {
      if (!on) return Promise.resolve({ ok: false, why: '대시보드가 꺼져 있어 물을 수 없음' })
      if (signal.aborted) return Promise.resolve({ ok: false, why: '일이 끝남' })
      if (waits.size >= MOST) return Promise.resolve({ ok: false, why: '기다리는 요청이 너무 많음' })
      return new Promise(answer => {
        const id = randomUUID(), at = Date.now()
        const done = (ok: boolean, why: string) => { clearTimeout(timer); waits.delete(id); signal.removeEventListener('abort', stop); tell(); answer({ ok, why }) }
        const stop = () => done(false, '일이 끝남'), timer = setTimeout(() => done(false, '시간이 지나 거절함'), wait)
        timer.unref()
        waits.set(id, { id, talk: q.talk, tool: q.tool, detail: q.detail, at, until: at + wait, done })
        signal.addEventListener('abort', stop, { once: true })
        tell()
      })
    },
    /** 대시보드에서 누른 답. true가 아니면 모두 거절이다. 이미 끝난 것이면 false를 돌려준다 */
    answer(id: unknown, ok: unknown): boolean {
      const w = typeof id === 'string' ? waits.get(id) : undefined
      if (!w) return false
      log(`대시보드에서 ${ok === true ? '허락함' : '거절함'}: ${w.tool}`)
      w.done(ok === true, ok === true ? '허락함' : '거절함')
      return true
    },
    list: (): LocalAsk[] => [...waits.values()].map(({ done: _, ...q }) => q),
    asking: (talk: string): boolean => [...waits.values()].some(w => w.talk === talk),
    /** 묻는 것이 생기거나 없어질 때 부른다. 돌려준 것을 부르면 그만둔다 */
    watch(f: () => void): () => void { eyes.add(f); return () => { eyes.delete(f) } },
  }
}
export type Asks = ReturnType<typeof openAsks>
