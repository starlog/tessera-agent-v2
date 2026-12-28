// 시험에서 OS마다 다른 것: 가짜 claude를 켜는 파일과 파일의 권한
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { WINDOWS } from '../proc.ts'

const FAKE = new URL('./fake-claude.mjs', import.meta.url)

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
