// 설치와 로그인, 연결, 사용률을 살핀다. AI를 부르지 않으므로 토큰이 들지 않는다. 계정이나 요금제의 이름은 밖으로 주지 않는다
import { execFile, spawn } from 'node:child_process'
import readline from 'node:readline'
import type { Health, Limit, Link } from '../types.ts'

export interface Program { bin: string; env: Record<string, string>; cwd: string }

const LEAST = [2, 1, 352] // 설정의 자세한 규칙(값에 따른 승인)을 아는 첫 판

const ran = ({ bin, env, cwd }: Program, args: string[]) => new Promise<{ out: string; missing: boolean }>(ok => {
  execFile(bin, args, { cwd, env, timeout: 60_000, maxBuffer: 1e6 }, (e, out) => ok({ out: String(out ?? ''), missing: e?.code === 'ENOENT' || e?.code === 'EACCES' }))
})

export const stateOf = (s: string): Link['state'] | 'wait' =>
  /connected/i.test(s) && !/not connected|disconnected/i.test(s) ? 'on' : /auth/i.test(s) ? 'login' : /pending|not checked/i.test(s) ? 'wait' : 'off'

export async function check(at: Program): Promise<Health> {
  const v = await ran(at, ['--version']), n = /(\d+)\.(\d+)\.(\d+)/.exec(v.out)?.slice(1).map(Number)
  if (v.missing || !n) return { ok: false, login: 'missing', why: 'claude를 찾을 수 없습니다. Claude Code를 설치하거나 bin에 경로를 적으세요' }
  const i = n.findIndex((x, k) => x !== LEAST[k])
  if (i >= 0 && n[i]! < LEAST[i]!) return { ok: false, login: 'old', why: `Claude Code가 오래됐습니다. claude update로 ${LEAST.join('.')} 이상으로 올리세요. 그 전에는 승인 규칙이 다르게 동작할 수 있습니다` }

  let a: { loggedIn?: boolean; authMethod?: string } = {}
  try { a = JSON.parse((await ran(at, ['auth', 'status'])).out) ?? {} } catch { /* 모르면 로그인하지 않은 것으로 본다 */ }
  if (!a.loggedIn) return { ok: false, login: 'none', why: 'Claude에 로그인되어 있지 않습니다. 이 컴퓨터에서 claude를 실행해 /login 하세요' }
  if (a.authMethod !== 'claude.ai') return { ok: true, login: 'key', why: 'claude.ai 계정이 아닌 방법(API 키 등)으로 로그인되어 있습니다. API 요금이 나올 수 있고, Slack 같은 claude.ai 연결은 쓸 수 없습니다' }

  const links = (await ran(at, ['mcp', 'list'])).out.split('\n').flatMap((s): Link[] => {
    const m = /^claude\.ai (.+?): .* - (.+)$/.exec(s)
    if (!m) return []
    const state = stateOf(m[2]!)
    return [{ name: m[1]!, state: state === 'wait' ? 'off' : state }]
  })
  return { ok: true, links }
}

const KINDS: Record<string, Limit['kind']> = { session: 'session', weekly_all: 'week', weekly_scoped: 'model' }

export function limits({ bin, env, cwd }: Program): Promise<Limit[]> {
  return new Promise(ok => {
    const p = spawn(bin, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', '', '--strict-mcp-config', '--tools', '', '--no-session-persistence'], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] })
    const late = setTimeout(() => done([]), 20_000)
    function done(list: any): void {
      clearTimeout(late)
      p.stdin.end()
      p.kill()
      ok((Array.isArray(list) ? list : []).flatMap((x): Limit[] => {
        const kind = Object.hasOwn(KINDS, x?.kind) && Number.isFinite(x.percent) ? KINDS[x.kind] : undefined
        if (!kind) return []
        const name = x.scope?.model?.display_name
        return [{ kind, ...(name && { name: String(name) }), percent: x.percent, reset: Date.parse(x.resets_at) || 0 }]
      }))
    }
    p.on('error', () => done([]))
    p.on('close', () => done([]))
    p.stdin.on('error', () => {})
    readline.createInterface({ input: p.stdout }).on('line', s => {
      let m
      try { m = JSON.parse(s) } catch { return }
      if (m?.type === 'control_response' && m.response?.request_id === 'plan') done(m.response.response?.rate_limits?.limits)
    })
    for (const [request_id, request] of [['start', { subtype: 'initialize' }], ['plan', { subtype: 'get_usage', skip_behaviors: true }]]) p.stdin.write(JSON.stringify({ type: 'control_request', request_id, request }) + '\n')
  })
}
