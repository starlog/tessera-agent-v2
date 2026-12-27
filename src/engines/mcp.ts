// 주인이 mcp.json에 적은 MCP 서버에 연결해 도구를 모은다. MCP를 모르는 모델 API를 직접 부르는 엔진이 쓴다
import { spawn } from 'node:child_process'
import readline from 'node:readline'
import type { Link, ServerSpec, ToolInfo, ToolResult } from './types.ts'

const START = 30_000, CALL = 20 * 60_000

interface Wire {
  ask(method: string, params: object, ms: number): Promise<any>
  tell(method: string): void
  close(): void
}
export interface OwnerTool extends ToolInfo {
  /** 허락은 부르는 쪽이 먼저 받는다. 답 없이 끊기면 던진다. 그때는 일이 되었는지 알 수 없다 */
  call(input: unknown): Promise<ToolResult>
}

/** mcp.json의 ${이름}과 ${이름:-없을 때}를 환경 변수로 바꾼다 */
function fill<T>(v: T, env: Record<string, string>): T {
  if (typeof v === 'string') return v.replace(/\$\{(\w+)(?::-([^}]*))?\}/g, (_, k: string, or?: string) => env[k] ?? or ?? '') as T
  if (Array.isArray(v)) return v.map(x => fill(x, env)) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, env)])) as T
  return v
}

function stdio(c: ServerSpec, env: Record<string, string>, cwd: string): Wire {
  const p = spawn(c.command ?? '', c.args ?? [], { cwd, env: { ...env, ...c.env }, stdio: ['pipe', 'pipe', 'ignore'], detached: true })
  const waits = new Map<number, { ok(v: unknown): void; fail(e: Error): void }>()
  let n = 0, dead: string | null = null
  const die = (why: string) => {
    dead ??= why
    for (const w of waits.values()) w.fail(new Error(dead))
    waits.clear()
  }
  const put = (o: object) => { p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n') }
  const kill = (signal: NodeJS.Signals) => { try { process.kill(-p.pid!, signal) } catch { /* 이미 끝남 */ } } // 손자 프로세스까지 끈다
  p.on('error', e => die(e.message))
  p.on('close', () => die('도구의 프로그램이 꺼졌습니다'))
  p.stdin.on('error', () => {})
  readline.createInterface({ input: p.stdout }).on('line', s => {
    let m
    try { m = JSON.parse(s) } catch { return }
    if (m?.method && m.id !== undefined) return put({ id: m.id, ...(m.method === 'ping' ? { result: {} } : { error: { code: -32601, message: 'method not found' } }) })
    const w = waits.get(m?.id)
    if (!w) return
    waits.delete(m.id)
    if (m.error) w.fail(new Error(m.error.message || '도구의 오류'))
    else w.ok(m.result)
  })
  return {
    ask: (method, params, ms) => new Promise((ok, fail) => {
      if (dead) return fail(new Error(dead))
      const id = ++n
      const late = setTimeout(() => { waits.delete(id); fail(new Error('도구가 제때 답하지 않았습니다')) }, ms)
      waits.set(id, { ok: v => { clearTimeout(late); ok(v) }, fail: e => { clearTimeout(late); fail(e) } })
      put({ id, method, params })
    }),
    tell(method) { if (!dead) put({ method }) },
    close() {
      p.stdin.end()
      if (!p.pid || p.exitCode !== null) return
      kill('SIGTERM')
      setTimeout(() => { if (p.exitCode === null && p.signalCode === null) kill('SIGKILL') }, 3000).unref()
    },
  }
}

/** 주소로 부르는 MCP(Streamable HTTP) */
function remote(url: string, headers: Record<string, string> = {}): Wire {
  const halt = new AbortController()
  let n = 0, session: string | null = null
  async function send(m: { id?: number; method: string; params?: object }, ms: number): Promise<unknown> {
    const r = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([halt.signal, AbortSignal.timeout(ms)]),
      headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(session && { 'Mcp-Session-Id': session }) },
      body: JSON.stringify({ jsonrpc: '2.0', ...m }),
    })
    session = r.headers.get('mcp-session-id') ?? session
    if (!r.ok) throw new Error(r.status === 401 ? '로그인이 필요합니다(auth)' : `HTTP ${r.status}`)
    if (m.id === undefined) { await r.body?.cancel(); return null }
    const text = await r.text(), stream = /event-stream/.test(r.headers.get('content-type') ?? '')
    const parts = stream ? text.split(/\r?\n\r?\n/).map(e => e.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('\n')).filter(s => s.trim()) : [text]
    const o = parts.map(s => JSON.parse(s)).find(x => x.id === m.id)
    if (!o) throw new Error('도구의 답이 없습니다')
    if (o.error) throw new Error(o.error.message || '도구의 오류')
    return o.result
  }
  return {
    ask: (method, params, ms) => send({ id: ++n, method, params }, ms),
    tell(method) { send({ method }, 10_000).catch(() => {}) },
    close() { halt.abort() },
  }
}

const contentOf = (list: unknown): ToolResult['content'] => (Array.isArray(list) ? list : []).map(c =>
  c?.type === 'text' ? { type: 'text', text: String(c.text) }
    : c?.type === 'image' ? { type: 'image', data: String(c.data), mimeType: String(c.mimeType) }
      : { type: 'text', text: JSON.stringify(c).slice(0, 2000) })

/** 연결하지 못한 서버는 빼고 상태만 알린다 */
export async function openServers(servers: Record<string, ServerSpec>, { env, cwd, signal }: { env: Record<string, string>; cwd: string; signal: AbortSignal }) {
  const tools: OwnerTool[] = [], wires: Wire[] = [], links: Link[] = []
  const close = () => { for (const w of wires.splice(0)) w.close() }
  signal.addEventListener('abort', close, { once: true })
  await Promise.all(Object.entries(servers).map(async ([name, raw]) => {
    try {
      signal.throwIfAborted()
      const c = fill(raw, env)
      if (c.type === 'sse') throw new Error('SSE 방식의 MCP는 쓸 수 없습니다')
      const wire = c.url ? remote(c.url, c.headers) : stdio(c, env, cwd), found: OwnerTool[] = []
      wires.push(wire)
      await wire.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'tessera-agent', version: '2.0.0' } }, START)
      wire.tell('notifications/initialized')
      let cursor: string | undefined
      do {
        const r = await wire.ask('tools/list', cursor ? { cursor } : {}, START)
        for (const t of r.tools ?? []) {
          found.push({
            name: `mcp__${name}__${t.name}`.replace(/[^\w-]/g, '_'),
            about: String(t.description ?? '').slice(0, 4000),
            schema: t.inputSchema ?? { type: 'object' },
            async call(input) {
              const a = await wire.ask('tools/call', { name: t.name, arguments: input }, CALL)
              return { content: contentOf(a?.content), ...(a?.isError && { error: true }) }
            },
          })
        }
        cursor = r.nextCursor
      } while (cursor)
      tools.push(...found)
      links.push({ name, state: 'on' })
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      links.push({ name, state: /auth/.test(why) ? 'login' : 'off', why })
    }
  }))
  return { tools, links, close() { signal.removeEventListener('abort', close); close() } }
}
