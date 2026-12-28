// 설치와 로그인, 연결, 사용률을 살핀다. AI를 부르지 않으므로 토큰이 들지 않는다. 계정이나 요금제의 이름은 밖으로 주지 않는다
import { execFile, spawn } from 'node:child_process'
import readline from 'node:readline'
import { launch } from '../../proc.ts'
import type { Health, Limit, Link, ModelChoice } from '../types.ts'

export interface Program { bin: string; env: Record<string, string>; cwd: string }

const LEAST = [2, 1, 352] // 설정의 자세한 규칙(값에 따른 승인)을 아는 첫 판

const ran = ({ bin, env, cwd }: Program, args: string[]) => new Promise<{ out: string; missing: boolean }>(ok => {
  const to = launch(bin, args, env)
  // Windows는 실행 파일이 아닌 것을 켜면 바로 던진다
  try { execFile(to.bin, to.args, { cwd, env: to.env, windowsHide: true, timeout: 60_000, maxBuffer: 1e6 }, (e, out) => ok({ out: String(out ?? ''), missing: e?.code === 'ENOENT' || e?.code === 'EACCES' })) } catch { ok({ out: '', missing: true }) }
})

export const stateOf = (s: string): Link['state'] | 'wait' =>
  /connected/i.test(s) && !/not connected|disconnected/i.test(s) ? 'on' : /auth/i.test(s) ? 'login' : /pending|not checked/i.test(s) ? 'wait' : 'off'

/** Claude Code의 판. 없거나 다른 프로그램이면 undefined */
export async function versionOf(at: Program): Promise<number[] | undefined> {
  const v = await ran(at, ['--version'])
  return v.missing ? undefined : /^(\d+)\.(\d+)\.(\d+).*Claude Code/m.exec(v.out)?.slice(1).map(Number)
}

/** 일을 맡길 수 없는 판이면 그 까닭 */
export function unfit(n: number[] | undefined): Health | undefined {
  if (!n) return { ok: false, login: 'missing', why: 'claude를 찾을 수 없습니다. Claude Code를 설치하세요. 설치했다면 .env의 CLAUDE_BIN에 경로를 적거나, 데스크톱 앱의 ‘연결 바꾸기’에서 고르세요' }
  const i = n.findIndex((x, k) => x !== LEAST[k])
  if (i >= 0 && n[i]! < LEAST[i]!) return { ok: false, login: 'old', why: `Claude Code가 오래됐습니다. claude update로 ${LEAST.join('.')} 이상으로 올리세요. 승인 규칙이 다르게 동작할 수 있어 그 전에는 일을 맡기지 않습니다` }
  return undefined
}

export async function check(at: Program): Promise<Health> {
  const bad = unfit(await versionOf(at))
  if (bad) return bad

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

/** 일을 맡기지 않고 켜서 이것만 묻는다. AI를 부르지 않는다. 답하지 않으면 undefined */
function inquire({ bin, env, cwd }: Program, request: { subtype: string; [k: string]: unknown }): Promise<any> {
  return new Promise<any>(ok => {
    const to = launch(bin, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', '', '--strict-mcp-config', '--tools', '', '--no-session-persistence'], env)
    const p = spawn(to.bin, to.args, { cwd, env: to.env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
    const late = setTimeout(() => done(undefined), 20_000)
    function done(v: any): void {
      clearTimeout(late)
      p.stdin.end()
      p.kill()
      ok(v)
    }
    p.on('error', () => done(undefined))
    p.on('close', () => done(undefined))
    p.stdin.on('error', () => {})
    readline.createInterface({ input: p.stdout }).on('line', s => {
      let m
      try { m = JSON.parse(s) } catch { return }
      if (m?.type === 'control_response' && m.response?.request_id === 'ask') done(m.response.response)
    })
    for (const [request_id, r] of [...(request.subtype === 'initialize' ? [] : [['start', { subtype: 'initialize' }]]), ['ask', request]]) p.stdin.write(JSON.stringify({ type: 'control_request', request_id, request: r }) + '\n')
  }).catch(() => undefined) // 켤 수 없는 파일이다
}

export async function limits(at: Program): Promise<Limit[]> {
  const list = (await inquire(at, { subtype: 'get_usage', skip_behaviors: true }))?.rate_limits?.limits
  return (Array.isArray(list) ? list : []).flatMap((x): Limit[] => {
    const kind = Object.hasOwn(KINDS, x?.kind) && Number.isFinite(x.percent) ? KINDS[x.kind] : undefined
    if (!kind) return []
    const name = x.scope?.model?.display_name
    return [{ kind, ...(name && { name: String(name) }), percent: x.percent, reset: Date.parse(x.resets_at) || 0 }]
  })
}

/** 이 계정으로 쓸 수 있는 모델. 답에 함께 오는 계정의 것은 버린다 */
export async function modelsOf(at: Program): Promise<ModelChoice[]> {
  const list = (await inquire(at, { subtype: 'initialize' }))?.models, good = (Array.isArray(list) ? list : []).filter(m => typeof m?.value === 'string' && /^[^\s-]\S{0,199}$/.test(m.value))
  if (!good.length) throw new Error('Claude Code에서 모델 목록을 받지 못했습니다. 로그인했는지 확인하고, 오래됐으면 claude update로 올리세요')
  const nameOf = (m: any) => String(m.displayName || m.value), real = (m: any) => String(m.resolvedModel || m.value)
  const base = good.find(m => m.value === 'default'), same = good.find(m => m !== base && base && real(m) === real(base))
  return [
    { id: '', name: same ? `Claude Code의 기본 모델 (${nameOf(same)})` : 'Claude Code의 기본 모델' },
    ...good.filter(m => m !== base).map(m => ({ id: m.value, name: nameOf(m), about: real(m) })),
  ]
}
