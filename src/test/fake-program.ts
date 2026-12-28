// 시험에서 OS마다 다른 것: 임시 폴더, 가짜 claude를 켜는 파일, 파일의 권한
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { WINDOWS } from '../proc.ts'

/** 허락한 폴더 밖에 늘 있는 파일 */
export const OUTSIDE = WINDOWS ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\drivers\\etc\\hosts') : '/etc/hosts'
const FAKE = new URL('./fake-claude.mjs', import.meta.url)

const made: string[] = []
process.on('exit', () => { for (const d of made) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) } catch { /* 아직 쓰는 프로그램이 있다. 임시 폴더라 남아도 된다 */ } })
/** 이 파일의 시험이 모두 끝나면 지우는 폴더. Windows는 쓰는 중인 폴더를 지우지 못하므로 도중에 지우지 않는다 */
export function tempDir(name: string, at = os.tmpdir()): string {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(at, `tessera-${name}-`)))
  made.push(d)
  return d
}

/** 환경 변수를 정해 둔 가짜 claude를 만들고 그 경로를 준다. 같은 이름으로 다시 부르면 바꾼다 */
export function fakeClaude(dir: string, env: Record<string, string> = {}, name = 'claude'): string {
  const file = path.join(dir, name + (WINDOWS ? '.mjs' : '.sh')), { pathname } = FAKE
  if (WINDOWS) fs.writeFileSync(file, `Object.assign(process.env, ${JSON.stringify(env)})\nawait import(${JSON.stringify(FAKE.href)})\n`)
  else fs.writeFileSync(file, `#!/bin/sh\n${Object.entries(env).map(([k, v]) => `export ${k}='${v}'\n`).join('')}exec '${process.execPath}' '${decodeURIComponent(pathname)}' "$@"\n`, { mode: 0o755 })
  return file
}

/** 주인만 읽는 권한인가. Windows에는 이런 권한이 없어 폴더의 권한을 물려받으므로 보지 않는다 */
export function ownerOnly(mode: number): void {
  if (!WINDOWS) assert.equal(mode & 0o777, 0o600)
}
