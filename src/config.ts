// .env에 적은 설정을 읽는다. 틀린 것은 무엇을 고치면 되는지 알리고 켜지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { engines } from './engines/index.ts'
import type { ServerSpec } from './engines/types.ts'
import { within } from './files.ts'

export class BadConfig extends Error {}
const bad = (why: string): never => { throw new BadConfig(why) }

/** 이 프로그램의 폴더 */
export const ROOT = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)))

export interface Config {
  url: URL
  key: string
  /** .env에서 고른 엔진과 그 설정. 고르지 않았으면 빈 글이고, 대시보드에서 고를 때까지 기다린다 */
  engine: string
  options: Record<string, unknown>
  /** 일하는 폴더 */
  cwd: string
  /** 비서의 기록을 두는 곳. v1의 것과 섞이지 않는다 */
  data: string
  settings: string
  servers: Record<string, ServerSpec>
  /** 함께 할 수 있는 일의 수와 일 하나의 시간 제한(ms) */
  most: number
  time: number
  /** 대시보드의 포트. null이면 열지 않는다 */
  port: number | null
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const get = (k: string) => env[k]?.trim() ?? ''
  const must = (k: string) => get(k) || bad(`${k}가 없습니다. .env를 확인하세요`)
  const home = (p: string) => path.resolve(p.replace(/^~(?=[\\/]|$)/, os.homedir()))
  const count = (k: string, or: number) => { const n = Number(get(k) || or); return Number.isFinite(n) && n >= 1 ? n : bad(`${k}는 1 이상의 수로 적으세요`) }

  let url: URL
  try { url = new URL('mcp/agent/work', must('TESSERA_URL').replace(/\/*$/, '/')) } catch (e) { return e instanceof BadConfig ? bad(e.message) : bad('TESSERA_URL이 올바르지 않습니다. 예: http://localhost:8080/') }
  const near = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (near || get('ALLOW_HTTP') === 'true'))) bad('다른 컴퓨터의 Tessera에는 https로 연결해야 합니다. 키와 글이 그대로 드러납니다. 믿을 수 있는 내부망이면 ALLOW_HTTP=true를 적으세요')
  const key = must('TESSERA_KEY'), engine = get('ENGINE'), names = Object.keys(engines).join(', ')
  const port = Number(get('DASHBOARD_PORT') || 7420)
  if (!Number.isInteger(port) || port < 0 || port > 65535) bad('DASHBOARD_PORT는 0부터 65535 사이의 수로 적으세요. 0이면 대시보드를 열지 않습니다')
  if (engine && !Object.hasOwn(engines, engine)) bad(`ENGINE=${engine}: 없는 엔진입니다. 고를 수 있는 것: ${names}`)

  const cwd = home(get('WORK_DIR') || '~/tessera-agent')
  if (within(cwd, ROOT) || within(ROOT, cwd)) bad(`일하는 폴더(${cwd})와 이 프로그램의 폴더는 서로 달라야 합니다. WORK_DIR을 바꾸세요`)
  const data = path.join(cwd, '.tessera', 'v2')
  fs.mkdirSync(data, { recursive: true, mode: 0o700 })

  // 고친 허락이 저장소에 올라가지 않게, 처음 켤 때 옮겨 적은 것을 쓴다
  const given = get('SETTINGS_FILE') || get('CLAUDE_SETTINGS_FILE') // 뒤의 것은 v1에서 쓰던 이름이다
  const settings = given ? home(given) : path.join(data, 'settings.json')
  if (!given && !fs.existsSync(settings)) fs.writeFileSync(settings, fs.readFileSync(path.join(ROOT, 'settings.json')), { mode: 0o600 })
  try { JSON.parse(fs.readFileSync(settings, 'utf8')) } catch (e) { bad(`${settings}을 읽을 수 없습니다: ${(e as Error).message}`) }

  const mcp = home(get('MCP_FILE') || path.join(ROOT, 'mcp.json'))
  let servers: Record<string, ServerSpec> = {}
  if (fs.existsSync(mcp)) try {
    servers = { ...JSON.parse(fs.readFileSync(mcp, 'utf8')).mcpServers }
    delete servers.studio // 비서의 도구와 승인이 쓰는 이름이다
    delete servers.approval
  } catch (e) { bad(`${mcp}를 읽을 수 없습니다: ${(e as Error).message}`) }

  const options = Object.fromEntries(Object.entries({ model: get('MODEL'), url: get('MODEL_URL'), key: get('MODEL_KEY'), context: get('MODEL_CONTEXT'), bin: get('CLAUDE_BIN') }).filter(([, v]) => v))
  return { url, key, engine, options, cwd, data, settings, servers, most: Math.floor(count('MAX_TASKS', 2)), time: count('TIMEOUT_MIN', 60) * 60_000, port: port || null }
}
