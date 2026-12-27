#!/usr/bin/env node
// 비서의 도구를 주는 MCP 서버(stdio). 에이전트가 켠다. 본체(core/bridge.ts)에 넘기고 답을 돌려줄 뿐, 키도 도구의 코드도 여기에는 없다
import http from 'node:http'
import readline from 'node:readline'
import { ai, type Tongue } from '../aiwords.ts'
import type { ToolInfo, ToolResult } from '../engines/types.ts'

const { TESSERA_TOOLS_URL: URL_ = '', TESSERA_TOOLS_TOKEN: TOKEN = '', TESSERA_TOOLS_LANG } = process.env
const LANG: Tongue = TESSERA_TOOLS_LANG === 'en' ? 'en' : 'ko'
const put = (o: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
const calls = new Map<unknown, AbortController>()

/** fetch는 오래 걸리는 답을 5분에 끊으므로 쓰지 않는다. 승인은 더 오래 걸릴 수 있다 */
function send<T>(to: string, body: object, signal?: AbortSignal): Promise<T> {
  return new Promise((ok, fail) => {
    const q = http.request(URL_ + to, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` } }, r => {
      const parts: Buffer[] = []
      r.on('data', (d: Buffer) => parts.push(d))
      r.on('error', fail)
      r.on('end', () => {
        if (r.statusCode !== 200) return fail(new Error(ai(LANG, '연결 프로그램이 받지 않았습니다({0})', r.statusCode)))
        try { ok(JSON.parse(Buffer.concat(parts).toString()) as T) } catch { fail(new Error(ai(LANG, '답을 읽을 수 없습니다'))) }
      })
    })
    q.on('error', fail)
    q.end(JSON.stringify(body))
  })
}

async function answer(id: unknown, method: string, params: Record<string, unknown>): Promise<object | null> {
  if (method === 'initialize') return { result: { protocolVersion: params.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'studio', version: '2.0.0' } } }
  if (method === 'ping') return { result: {} }
  if (method === 'tools/list') {
    const list = await send<ToolInfo[]>('/list', {})
    return { result: { tools: list.map(t => ({ name: t.name, description: t.about, inputSchema: t.schema, annotations: { readOnlyHint: t.reads ?? false, destructiveHint: t.destroys ?? false, openWorldHint: false } })) } }
  }
  if (method !== 'tools/call') return { error: { code: -32601, message: 'method not found' } }
  const halt = new AbortController()
  calls.set(id, halt)
  try {
    const r = await send<ToolResult>('/call', { name: params.name, input: params.arguments ?? {} }, halt.signal)
    return { result: { content: r.content, ...(r.error && { isError: true }) } }
  } catch (e) {
    if (halt.signal.aborted) return null // 그만두라고 한 것에는 답하지 않는다
    return { result: { content: [{ type: 'text', text: ai(LANG, '연결 프로그램에 닿지 않습니다: {0}', e instanceof Error ? e.message : e) }], isError: true } }
  } finally { calls.delete(id) }
}

readline.createInterface({ input: process.stdin }).on('line', async s => {
  let m
  try { m = JSON.parse(s) } catch { return }
  if (m?.method === 'notifications/cancelled') return calls.get(m.params?.requestId)?.abort()
  if (typeof m?.method !== 'string' || m.id === undefined) return
  try {
    const r = await answer(m.id, m.method, m.params ?? {})
    if (r) put({ id: m.id, ...r })
  } catch (e) { put({ id: m.id, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } }) }
}).on('close', () => process.exit(0))
