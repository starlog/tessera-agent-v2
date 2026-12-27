// 실제로 돌아가는 가장 작은 엔진. 새 AI를 붙일 때 이 파일을 복사해 고친다(docs/add-engine.md).
// 흐름은 하나다: AI에게 묻는다 → 도구를 부르면 결과를 주고 다시 묻는다 → 말로 답하면 끝낸다
import { randomUUID } from 'node:crypto'
import type { Content, Engine, ToolInfo } from './types.ts'

export type Message =
  | { role: 'system' | 'user' | 'assistant'; text: string }
  | { role: 'tool'; name: string; content: Content[]; error: boolean }
export interface Reply { text: string; tool?: { name: string; input: unknown } }

/** 바꿀 곳: AI와 말하는 함수. HTTP로 부르거나 프로그램을 실행한다 */
export type Model = (messages: Message[], tools: ToolInfo[], signal: AbortSignal) => Promise<Reply>

const echo: Model = async messages => {
  const last = messages.findLast(m => m.role === 'user')
  return { text: `들은 말: ${last?.role === 'user' ? last.text : ''}` }
}
const STEPS = 50 // AI가 도구만 끝없이 부르는 것을 막는다

/** AI가 멈춤 신호를 듣지 않아도 기다리지 않고 끝낸다 */
function untilStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((ok, fail) => {
    const stop = () => fail(new Error('멈췄습니다'))
    if (signal.aborted) stop()
    signal.addEventListener('abort', stop, { once: true })
    work.then(ok, fail).finally(() => signal.removeEventListener('abort', stop))
  })
}

export function example(model: Model = echo): Engine {
  const sessions = new Map<string, Message[]>() // 끄면 사라진다. 오래 이으려면 파일에 적거나 AI의 세션을 쓴다

  return {
    name: 'example',
    can: { resume: true, images: true, steer: true, chat: true, rereads: true },

    async check() { return { ok: true } },

    async run(job, on) {
      const session = job.session ?? randomUUID()
      const messages: Message[] = [...(sessions.get(session) ?? []), { role: 'user', text: job.text }]
      const more: string[] = []
      job.onMore(text => { more.push(text) })

      try {
        for (let i = 0; i < STEPS; i++) {
          job.signal.throwIfAborted()
          on.step('생각하고 있어요')
          const reply = await untilStopped(model([{ role: 'system', text: job.system + (job.memo ?? '') }, ...messages], job.tools.list(), job.signal), job.signal)
          messages.push({ role: 'assistant', text: reply.text })

          if (reply.tool) {
            if (reply.text) on.note(reply.text)
            const { name, input } = reply.tool
            const result = await untilStopped(job.tools.call(name, input), job.signal)
            messages.push({ role: 'tool', name, content: result.content, error: result.error ?? false })
          }
          if (more.length) messages.push(...more.splice(0).map(text => ({ role: 'user' as const, text })))
          else if (!reply.tool) {
            sessions.set(session, messages)
            return { text: reply.text, session }
          }
        }
        return { text: '', error: `도구를 ${STEPS}번 넘게 불러 멈췄습니다` }
      } catch (e) {
        return { text: '', error: e instanceof Error ? e.message : String(e) }
      }
    },
  }
}
