// 켜 둔 claude 하나. 줄마다 JSON으로 말하고 듣는다(claude -p --input-format stream-json)
import { spawn } from 'node:child_process'
import readline from 'node:readline'
import { GROUP, killTree, launch } from '../../proc.ts'
import type { Usage } from '../types.ts'

export interface Ears {
  /** 도구를 부르려 한다. 입력을 적는 동안에도 온다 */
  onTool(name: string): void
  onThink(): void
  onNote(text: string): void
  onUsage(u: Usage): void
  /** 켜졌다. servers는 서버와 상태, tools는 쓸 수 있는 도구의 이름. 알려 주지 않으면 null */
  onStart(session: string, servers: { name: string; status: string }[], tools: string[] | null): void
}
export interface Heard {
  text: string
  error?: string
  /** 프로그램이 꺼지지 않아 다음 일에 이어 쓸 수 있다 */
  alive: boolean
}
const WAIT = 3000 // 문맥의 크기를 알려 줄 때까지, 그리고 스스로 꺼질 때까지 기다릴 시간

/** claude는 말에 적힌 @경로의 파일을 도구 없이 스스로 읽어 붙인다. 도구를 모두 꺼도, 묻게 해도 그렇다. 말은 게임 서버를 거쳐 오므로
 * @ 뒤를 띄워 그 기능이 알아보지 못하게 한다. 메일 주소는 그대로 둔다 */
export const unhook = (s: string): string => s.replace(/(?<![A-Za-z0-9._%+-])@(?=\S)|@(?=[^A-Za-z0-9\s])/g, '@ ')

export function startAgent(bin: string, args: string[], { cwd, env }: { cwd: string; env: Record<string, string> }) {
  const to = launch(bin, args, env), p = spawn(to.bin, to.args, { cwd, env: to.env, stdio: ['pipe', 'pipe', 'pipe'], ...GROUP })
  let ears: Ears | null = null, done: ((h: Heard) => void) | null = null
  let out: string[] = [], held = '', bad: string | null = null, err = ''
  let sent = 0, seen = 0 // 보낸 말과 claude가 받았다고 알린 말의 수. 같아야 모두 답한 것이다
  let asking: NodeJS.Timeout | null = null, dead = false

  const put = (o: object) => { if (!dead) p.stdin.write(JSON.stringify(o) + '\n') }
  function settle(h: Heard): void {
    if (asking) clearTimeout(asking)
    asking = null
    const f = done
    done = null
    ears = null
    f?.(h)
  }
  const gone = new Promise<void>(ok => {
    const over = (why: string) => {
      dead = true
      ok()
      settle({ text: out.join('\n\n'), error: bad ?? (err.trim() || why), alive: false })
    }
    p.on('error', e => over(`claude를 실행하지 못했습니다: ${e.message}`))
    p.on('close', code => over(`claude가 답을 끝내지 않고 꺼졌습니다(종료 코드 ${code})`))
  })
  p.stdin.on('error', () => {})
  p.stderr.on('data', d => { err = (err + d).slice(-2000) })

  /** 뒤에 도구가 이어지면 중간에 한 말이고, 아니면 마지막 답이다 */
  function flush(): void {
    if (held.trim()) ears?.onNote(held.trim())
    held = ''
  }
  function finish(): void {
    if (asking) clearTimeout(asking)
    asking = null
    if (done && seen >= sent) settle({ text: out.join('\n\n'), alive: true })
  }
  /** 끝내기 전에 문맥이 얼마나 찼는지 묻는다. 토큰이 들지 않는다. 그 사이에 온 말은 이어서 한다 */
  function measure(): void {
    asking ??= setTimeout(finish, WAIT)
    put({ type: 'control_request', request_id: 'context', request: { subtype: 'get_context_usage', detail: 'summary' } })
  }

  function hear(m: any): void {
    const mine = !m.parent_tool_use_id // 나눠서 조사하는 쪽의 말은 뺀다
    if (m.type === 'system' && m.subtype === 'init') ears?.onStart(String(m.session_id ?? ''), Array.isArray(m.mcp_servers) ? m.mcp_servers : [], Array.isArray(m.tools) ? m.tools.map(String) : null)
    else if (m.type === 'stream_event' && mine && m.event?.type === 'content_block_start') {
      const b = m.event.content_block
      if (b?.type === 'tool_use') { flush(); ears?.onTool(String(b.name)) } else if (b?.type === 'thinking') ears?.onThink()
    } else if (m.type === 'assistant' && mine) {
      for (const b of m.message?.content ?? []) {
        if (b.type === 'text') held += (held && '\n') + b.text
        else if (b.type === 'tool_use') { flush(); ears?.onTool(String(b.name)) }
      }
    } else if (m.type === 'user') {
      if (m.isReplay) seen++
      else if (mine && Array.isArray(m.message?.content) && m.message.content.some((b: any) => b.type === 'tool_result')) ears?.onThink()
    } else if (m.type === 'result') {
      held = ''
      const u = m.usage ?? {}
      ears?.onUsage({ input: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), ...(Number.isFinite(u.cache_read_input_tokens) && { cached: u.cache_read_input_tokens }), output: u.output_tokens || 0 })
      if (m.is_error) {
        bad = String(m.result || m.errors?.join('\n') || m.subtype)
        p.stdin.end() // 꺼지면 settle한다
        setTimeout(() => killTree(p, 'SIGKILL'), WAIT).unref()
        return
      }
      bad = null
      if (m.result) out.push(String(m.result))
      if (seen >= sent) measure()
    } else if (m.type === 'control_response' && m.response?.request_id === 'context') {
      const c = m.response.response
      if (c?.maxTokens > 0) ears?.onUsage({ input: 0, output: 0, context: { used: c.totalTokens, max: c.maxTokens } })
      if (asking) finish()
    }
  }
  readline.createInterface({ input: p.stdout }).on('line', s => {
    let m
    try { m = JSON.parse(s) } catch { return }
    if (m) hear(m)
  })

  function say(text: string): void {
    sent++
    put({ type: 'user', message: { role: 'user', content: unhook(text) } })
  }
  return {
    gone,
    get dead() { return dead },
    /** 일 하나를 맡긴다. 앞의 일이 끝난 뒤에만 부른다 */
    turn(texts: string[], to: Ears): Promise<Heard> {
      out = []
      held = err = ''
      bad = null
      ears = to
      return new Promise(ok => {
        if (dead) return ok({ text: '', error: 'claude가 꺼졌습니다', alive: false })
        done = ok
        texts.forEach(say)
      })
    },
    /** 일하는 중에 말을 더한다 */
    add(text: string): void { if (done) say(text) },
    /** 스스로 끝내게 하고, 안 되면 끈다 */
    end(): void {
      p.stdin.end()
      setTimeout(() => killTree(p, 'SIGKILL'), WAIT).unref()
    },
    kill(): void {
      killTree(p, 'SIGTERM') // claude가 켠 도구까지 끈다
      setTimeout(() => killTree(p, 'SIGKILL'), WAIT).unref()
    },
  }
}
export type Agent = ReturnType<typeof startAgent>
