// 이 컴퓨터의 claude를 찾는다. PATH에 없어도 흔히 설치되는 자리를 본다. Finder나 시작 메뉴에서 켠 앱은 PATH가 짧다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { WINDOWS } from '../../proc.ts'

export interface Where { env?: NodeJS.ProcessEnv; home?: string; windows?: boolean; /** 홈 밖의 설치 자리 */ system?: string[] }

const SYSTEM = ['/opt/homebrew/bin', '/usr/local/bin', '/home/linuxbrew/.linuxbrew/bin', '/usr/bin']
const NPM = ['node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'] // npm 꾸러미에 든 진짜 프로그램. 어느 OS에서나 이 이름이다

function runs(file: string, windows: boolean): boolean {
  try {
    if (!fs.statSync(file).isFile()) return false
    if (!windows) fs.accessSync(file, fs.constants.X_OK)
    return true
  } catch { return false }
}
/** 폴더에 있는 claude. Windows의 claude.cmd는 바로 켤 수 없어 그것이 부르는 프로그램을 찾는다 */
function inside(dir: string, windows: boolean): string | undefined {
  const names = windows ? [path.join(dir, 'claude.exe'), ...(fs.existsSync(path.join(dir, 'claude.cmd')) ? [path.join(dir, ...NPM)] : [])] : [path.join(dir, 'claude')]
  return names.find(f => runs(f, windows))
}
/** nvm으로 깐 Node마다 있는 bin. 새 판부터 */
function nvm(home: string): string[] {
  const at = path.join(home, '.nvm', 'versions', 'node')
  try { return fs.readdirSync(at).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map(v => path.join(at, v, 'bin')) } catch { return [] }
}

/** given: 주인이 적은 경로나 이름. 경로를 적었으면 다른 것으로 바꾸지 않는다. 찾지 못하면 있어야 할 자리를 준다(켜 보면 없다고 알게 된다) */
export function findClaude(given = '', { env = process.env, home = os.homedir(), windows = WINDOWS, system = SYSTEM }: Where = {}): string {
  given = given.replace(/^~(?=[\\/])/, () => home)
  if (/[\\/]/.test(given)) return windows && /\.cmd$/i.test(given) ? inside(path.dirname(given), windows) ?? given : given
  const value = (k: string) => Object.entries(env).find(([x]) => x.toUpperCase() === k)?.[1] ?? '' // Windows에서는 Path라고도 적는다
  const own = path.join(home, '.local', 'bin') // 공식 설치 프로그램이 두는 자리
  const dirs = [
    ...value('PATH').split(windows ? ';' : ':').filter(d => path.isAbsolute(d)), // 상대 경로는 일하는 폴더에 놓인 것을 켤 수 있다
    own,
    ...(windows
      ? [value('APPDATA') && path.join(value('APPDATA'), 'npm'), value('LOCALAPPDATA') && path.join(value('LOCALAPPDATA'), 'Microsoft', 'WinGet', 'Links')]
      : [...system, path.join(home, '.claude', 'local'), path.join(home, '.npm-global', 'bin'), path.join(home, '.volta', 'bin'), path.join(home, '.bun', 'bin'), ...nvm(home)]),
  ]
  for (const d of dirs) { const f = d && inside(d, windows); if (f) return f }
  return path.join(own, windows ? 'claude.exe' : 'claude')
}
