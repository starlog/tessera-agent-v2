// 웹 대시보드. 이 컴퓨터에서만 열린다(127.0.0.1). 상태를 보이고, AI와 접근 수준, 폴더를 고르고, 세계 밖의 일을 허락한다. 허락을 묻는 내용 말고는 대화의 글과 토큰이 보이지 않는다
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { BadChoice } from '../core/brain.ts'
import { BadAccess } from '../policy/access.ts'
import { BadFolder } from '../policy/folders.ts'
import { langOf, screen, say, type Lang } from '../words.ts'

const PAGE = new URL('./page.html', import.meta.url), BIG = 200_000

/** 다른 웹 페이지가 이 주소로 요청하거나(CSRF) 이름을 바꿔 들어오는 것(DNS 리바인딩)을 막는다 */
export function allowed(q: Pick<http.IncomingMessage, 'method' | 'url' | 'headers'>, port: number): boolean {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`], { host, origin } = q.headers
  if (!host || !hosts.includes(host)) return false
  if (origin !== undefined && !hosts.some(h => origin === `http://${h}`)) return false
  if (['cross-site', 'same-site'].includes(String(q.headers['sec-fetch-site']))) return q.method === 'GET' && q.url === '/' // 링크로 여는 것만
  return q.method === 'GET' || (q.method === 'POST' && /^application\/json\b/.test(q.headers['content-type'] ?? ''))
}

export interface DashboardOptions {
  port: number
  /** lang은 보는 사람의 언어다. 화면이 X-Lang으로 알린다 */
  state(lang: Lang): object
  actions: Record<string, (a: Record<string, unknown>, lang: Lang) => unknown>
  /** 허락을 물을 것이 생기거나 없어질 때 부른다 */
  watch(f: () => void): () => void
  log(...a: unknown[]): void
}

/** 열지 못해도 던지지 않는다. 대시보드가 없어도 비서는 일한다 */
export async function openDashboard({ port, state, actions, watch, log }: DashboardOptions): Promise<{ port: number | null; close(): Promise<void> }> {
  const portOf = () => (server.address() as AddressInfo).port
  const server = http.createServer(async (q, s) => {
    const lang = langOf(q.headers['x-lang'])
    const send = (code: number, o: object) => { s.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify(o)) }
    try {
      if (!allowed(q, portOf())) { q.resume(); return send(403, { error: say(lang, '허락되지 않은 요청입니다') }) }
      if (q.method === 'GET') {
        if (q.url === '/api/state') return send(200, state(lang))
        if (q.url === '/api/alerts') { // 가려진 탭에서는 타이머가 늦어지므로 밀어 준다. 내용은 없고, 화면이 상태를 다시 읽는다
          s.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).write(': 열림\n\n')
          s.on('close', watch(() => { s.write('data: ask\n\n') }))
          return
        }
        if (!/^\/(\?lang=([a-z]{2})?)?$/.test(q.url ?? '')) return send(404, { error: say(lang, '없는 주소입니다') })
        const nonce = randomBytes(16).toString('base64')
        s.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': `default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        }).end(fs.readFileSync(PAGE, 'utf8').replace('<script>', `<script nonce="${nonce}">`).replace('/*WORDS*/{}', screen))
        return
      }
      const name = q.url?.replace(/^\/api\//, '') ?? '', parts: Buffer[] = []
      let size = 0
      for await (const d of q) { size += d.length; if (size > BIG) { send(413, { error: say(lang, '너무 큽니다') }); return void q.destroy() } parts.push(d) }
      if (!Object.hasOwn(actions, name)) return send(404, { error: say(lang, '없는 주소입니다') })
      const a = JSON.parse(Buffer.concat(parts).toString() || '{}')
      send(200, (await actions[name]!(a && typeof a === 'object' && !Array.isArray(a) ? a : {}, lang)) as object ?? { ok: true })
    } catch (e) {
      const mine = e instanceof BadChoice || e instanceof BadFolder || e instanceof BadAccess || e instanceof SyntaxError
      if (!mine) log('대시보드 오류:', e)
      if (!s.headersSent) send(mine ? 400 : 500, { error: say(lang, e instanceof Error ? e.message : String(e)) })
    }
  })
  const on = await new Promise<boolean>(ok => {
    server.once('error', (e: NodeJS.ErrnoException) => {
      log(e.code === 'EADDRINUSE' ? `대시보드를 열지 못했습니다. ${port} 포트를 다른 프로그램이 씁니다. .env의 DASHBOARD_PORT를 바꾸세요` : `대시보드를 열지 못했습니다: ${e.message}`)
      ok(false)
    })
    server.listen(port, '127.0.0.1', () => ok(true))
  })
  if (on) log(`대시보드: http://localhost:${portOf()}/`)
  return {
    port: on ? portOf() : null,
    close: () => new Promise(ok => { if (!on) return ok(); server.close(() => ok()); server.closeAllConnections() }),
  }
}
