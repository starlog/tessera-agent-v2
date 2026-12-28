// claude 찾기. 두 가지 OS의 모양을 어느 컴퓨터에서나 본다
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { findClaude } from '../engines/claude/find.ts'
import { WINDOWS } from '../proc.ts'
import { tempDir } from './fake-program.ts'

const put = (...p: string[]) => { const f = path.join(...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '', { mode: 0o755 }); return f }

test('claude 찾기: PATH가 먼저이고, 없으면 흔한 자리를 보고, 적은 경로는 바꾸지 않는다', { skip: WINDOWS }, () => {
  const home = tempDir('find'), bin = path.join(home, 'bin'), at = (given?: string, PATH = bin) => findClaude(given, { env: { PATH }, home, windows: false, system: [] })
  const own = path.join(home, '.local/bin/claude')
  assert.equal(at(), own) // 없으면 있어야 할 자리
  put(home, '.nvm/versions/node/v9.0.0/bin/claude')
  const late = put(home, '.nvm/versions/node/v24.1.0/bin/claude')
  assert.equal(at(), late)
  put(own)
  assert.equal(at(), own)
  fs.mkdirSync(path.join(bin, 'claude'), { recursive: true })
  assert.equal(at(), own, '폴더는 프로그램이 아니다')
  fs.rmdirSync(path.join(bin, 'claude'))
  fs.writeFileSync(path.join(bin, 'claude'), '', { mode: 0o644 })
  assert.equal(at(), own, '실행할 수 없는 것은 넘긴다')
  fs.rmSync(path.join(bin, 'claude'))
  const first = put(bin, 'claude')
  assert.equal(at(), first)
  assert.equal(at('claude'), first)
  assert.equal(at('', '.:bin'), own, '상대 경로는 보지 않는다')
  assert.equal(at('/없는/claude'), '/없는/claude')
  assert.equal(at('~/x/claude'), path.join(home, 'x/claude'))
})

test('claude 찾기(Windows): claude.cmd 대신 그것이 부르는 claude.exe를 켠다', () => {
  const home = tempDir('find'), npm = path.join(home, 'Roaming', 'npm'), at = (given = '', more = {}) => findClaude(given, { env: { Path: 'x;y', APPDATA: path.join(home, 'Roaming'), LOCALAPPDATA: path.join(home, 'Local'), ...more }, home, windows: true })
  const own = path.join(home, '.local', 'bin', 'claude.exe'), cmd = put(npm, 'claude.cmd')
  assert.equal(at(), own)
  const real = put(npm, 'node_modules/@anthropic-ai/claude-code/bin/claude.exe')
  assert.equal(at(), real)
  assert.equal(at(cmd), real, '주인이 claude.cmd를 적어도 된다')
  put(own)
  assert.equal(at(), own)
  assert.equal(at('', { Path: npm }), real)
  assert.equal(at('D:\\없는\\claude.exe'), 'D:\\없는\\claude.exe')
})
