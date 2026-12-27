// 주인의 답을 기다린다. 서버는 물은 것의 번호와 답을 따로 보낸다

export interface Answer { id: string; ok: boolean; why?: string }

export function openApprovals() {
  const waits = new Map<string, { talk: string; done(a: Answer): void }>()
  const early = new Map<string, Answer>() // 물은 것의 번호를 받기 전에 온 답

  return {
    /** 답이 올 때까지 기다린다. 일이 끝나면 거절로 본다 */
    wait(id: string, talk: string, signal: AbortSignal): Promise<Answer> {
      const came = early.get(id)
      if (came) { early.delete(id); return Promise.resolve(came) }
      return new Promise(ok => {
        const end = (a: Answer) => { waits.delete(id); signal.removeEventListener('abort', stop); ok(a) }
        const stop = () => end({ id, ok: false, why: '일이 끝남' })
        if (signal.aborted) return stop()
        waits.set(id, { talk, done: end })
        signal.addEventListener('abort', stop, { once: true })
      })
    },
    /** 서버가 보낸 답 */
    answer(a: Answer): void {
      const w = waits.get(a.id)
      if (w) return w.done(a)
      early.set(a.id, a)
      if (early.size > 100) early.delete(early.keys().next().value!) // 끝난 일의 답이 쌓이지 않게 한다
    },
    /** 이 대화가 주인의 답을 기다리는가 */
    asking: (talk: string): boolean => [...waits.values()].some(w => w.talk === talk),
  }
}
export type Approvals = ReturnType<typeof openApprovals>
