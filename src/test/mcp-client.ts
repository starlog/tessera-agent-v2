// 시험에 쓰는 작은 MCP 클라이언트. 에이전트가 하는 것처럼 도구의 서버를 켜고 부른다
import { spawn } from 'node:child_process'
import readline from 'node:readline'
import type { McpServer, ToolInfo, ToolResult } from '../engines/types.ts'

export function connect(s: McpServer) {
  const p = spawn(s.command, s.args, { env: { PATH: process.env.PATH, ...s.env }, stdio: ['pipe', 'pipe', 'inherit'] }), waits = new Map<number, (m: any) => void>()
  let n = 0
  const put = (o: object) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
  const ask = (method: string, params: object = {}): Promise<any> => new Promise((ok, fail) => {
    const id = ++n
    waits.set(id, m => { waits.delete(id); if (m.error) fail(new Error(m.error.message)); else ok(m.result) })
    put({ id, method, params })
  })
  readline.createInterface({ input: p.stdout }).on('line', l => { const m = JSON.parse(l); waits.get(m.id)?.(m) })
  return {
    ask,
    raw: async () => (await ask('tools/list')).tools,
    list: async (): Promise<ToolInfo[]> => (await ask('tools/list')).tools.map((t: any) => ({ name: t.name, about: t.description, schema: t.inputSchema })),
    async call(name: string, input: unknown): Promise<ToolResult> {
      const r = await ask('tools/call', { name, arguments: input })
      return { content: r.content, ...(r.isError && { error: true }) }
    },
    /** 마지막으로 부른 것을 그만둔다 */
    cancel: () => put({ method: 'notifications/cancelled', params: { requestId: n } }),
    close: () => { p.stdin.end() },
  }
}
