// MCP를 쓰는 에이전트에 비서의 도구를 이어 준다. 에이전트가 켠 tools/mcp.ts가 여기로 묻고, 일은 본체가 한다.
// 이 컴퓨터 안에서만 열고, 대화마다 다른 토큰을 준다. 게임 서버의 키는 넘기지 않는다
import { randomBytes } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import type { McpServer, ToolInfo, ToolResult } from '../engines/types.ts'
import { SERVER } from '../policy/gate.ts'

export interface Bridged {
  list(): ToolInfo[]
  call(name: string, input: unknown, signal?: AbortSignal): Promise<ToolResult>
}

const MCP = fileURLToPath(new URL('../tools/mcp.ts', import.meta.url)), BIG = 8e6
// 데스크톱 앱에서는 execPath가 Node가 아니라 Electron이다. 이것이 있어야 Node처럼 돈다. 다른 프로그램에 번지지 않게 여기서만 준다
const AS_NODE: Record<string, string> = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}

export async function openBridge() {
  const boxes = new Map<string, Bridged>()

  const server = http.createServer((q, s) => {
    const box = boxes.get(/^Bearer (\w+)$/.exec(q.headers.authorization ?? '')?.[1] ?? '')
    if (q.method !== 'POST' || !box) { q.resume(); s.writeHead(403).end(); return }
    const parts: Buffer[] = [], gone = new AbortController()
    let size = 0
    q.on('data', (d: Buffer) => { size += d.length; if (size <= BIG) parts.push(d) })
    s.on('close', () => { if (!s.writableFinished) gone.abort() }) // 에이전트가 그만두면 승인을 받아도 하지 않는다
    q.on('end', async () => {
      const send = (code: number, body: unknown) => { if (!s.destroyed) s.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body)) }
      if (size > BIG) return send(413, {})
      try {
        const m = JSON.parse(Buffer.concat(parts).toString() || '{}')
        if (q.url === '/list') send(200, box.list())
        else if (q.url === '/call') send(200, await box.call(String(m.name), m.input, gone.signal))
        else send(404, {})
      } catch (e) { send(500, { why: e instanceof Error ? e.message : String(e) }) }
    })
  })
  server.requestTimeout = 0 // 승인을 오래 기다릴 수 있다
  await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok) })
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    /** 도구 상자를 MCP 서버로 준다. close를 부르면 그 토큰은 쓸 수 없다 */
    add(box: Bridged): { server: McpServer; close(): void } {
      const token = randomBytes(32).toString('hex')
      boxes.set(token, box)
      return {
        server: { name: SERVER, command: process.execPath, args: [MCP], env: { ...AS_NODE, TESSERA_TOOLS_URL: url, TESSERA_TOOLS_TOKEN: token } },
        close: () => { boxes.delete(token) },
      }
    },
    async close(): Promise<void> {
      boxes.clear()
      server.closeAllConnections()
      await new Promise(ok => server.close(ok))
    },
  }
}
export type Bridge = Awaited<ReturnType<typeof openBridge>>
