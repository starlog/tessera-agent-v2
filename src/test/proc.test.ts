// 켠 프로그램과 그 자손을 함께 끄기. 세 OS에서 진짜 프로세스로 해 본다
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { startAgent } from '../engines/claude/agent.ts'
import { openServers } from '../engines/mcp.ts'
import { safeEnv } from '../engines/env.ts'
import { GROUP, killTree, launch } from '../proc.ts'

const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
const until = async <T>(f: () => T | undefined | false, what: string): Promise<T> => { for (let i = 0; i < 1000; i++) { const v = f(); if (v) return v; await pause(10) } assert.fail(`시간 초과: ${what}`) }
/** 손자를 켜고, 그 번호와 자기 번호를 적고, 스스로는 꺼지지 않는 프로그램. MCP로 부르면 도구가 없다고 답한다 */
const PARENT = `import { spawn } from 'node:child_process'
import fs from 'node:fs'
import readline from 'node:readline'
const kid = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
fs.writeFileSync(new URL('./pids.tmp', import.meta.url), JSON.stringify([process.pid, kid.pid]))
fs.renameSync(new URL('./pids.tmp', import.meta.url), new URL('./pids', import.meta.url))
setInterval(() => {}, 1000)
readline.createInterface({ input: process.stdin }).on('line', s => { const m = JSON.parse(s); if (m.id !== undefined) console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: m.method === 'tools/list' ? { tools: [] } : {} })) })
`

test('멈추면 켠 프로그램과 그 손자까지 꺼진다: 직접, 엔진의 claude, 주인의 MCP', async t => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tessera proc-'))), env = safeEnv()
  const made: number[] = []
  t.after(() => { for (const pid of made) try { process.kill(pid, 'SIGKILL') } catch { /* 이미 끝남 */ } fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) })
  const ways: Record<string, (file: string) => Promise<() => void>> = {
    async 직접(file) { const to = launch(file, [], env), p = spawn(to.bin, to.args, { env: to.env, stdio: ['pipe', 'ignore', 'inherit'], ...GROUP }); return () => killTree(p, 'SIGTERM') },
    async claude(file) { const a = startAgent(file, [], { cwd: dir, env }); return () => a.kill() },
    async mcp(file) { const s = await openServers({ own: { command: process.execPath, args: [file] } }, { env, cwd: dir, signal: new AbortController().signal }); assert.equal(s.links[0]!.state, 'on'); return () => s.close() },
  }
  for (const [name, start] of Object.entries(ways)) {
    const at = path.join(dir, name)
    fs.mkdirSync(at)
    fs.writeFileSync(path.join(at, 'parent.mjs'), PARENT)
    const stop = await start(path.join(at, 'parent.mjs'))
    const pids: number[] = JSON.parse(await until(() => fs.existsSync(path.join(at, 'pids')) && fs.readFileSync(path.join(at, 'pids'), 'utf8'), `${name} 켜기`))
    made.push(...pids)
    assert.ok(pids.every(alive), name)
    stop()
    await until(() => !pids.some(alive), `${name} 끄기`)
  }
})
