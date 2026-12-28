// Finder나 시작 메뉴에서 켠 앱은 셸의 설정을 읽지 않아 PATH가 짧다. claude와 MCP가 npx 같은 것을 찾게 셸에 물어 채운다
import { spawn } from 'node:child_process'
import path from 'node:path'

const WAIT = 4000

function ask(shell) {
  return new Promise(ok => {
    let out = ''
    const p = spawn(shell, ['-ilc', '/usr/bin/env'], { stdio: ['ignore', 'pipe', 'ignore'], detached: true })
    const end = () => { clearTimeout(late); ok(out.split('\n').findLast(s => s.startsWith('PATH='))?.slice(5) ?? '') }
    const late = setTimeout(() => { try { process.kill(-p.pid, 'SIGKILL') } catch { /* 이미 끝남 */ } p.stdout.destroy(); end() }, WAIT) // 셸의 설정이 무엇을 기다리면 그만둔다
    p.stdout.setEncoding('utf8').on('data', d => { out += d })
    p.on('error', end)
    p.on('close', end)
  })
}

/** 터미널에서 켰으면 그대로 둔다. Windows의 앱은 시스템의 PATH를 받으므로 하지 않는다 */
export async function fillPath(env = process.env) {
  if (process.platform === 'win32' || env.TERM) return
  const shell = env.SHELL && path.isAbsolute(env.SHELL) ? env.SHELL : process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash'
  const more = await ask(shell)
  env.PATH = [...new Set([...more.split(':'), ...(env.PATH ?? '').split(':')].filter(d => path.isAbsolute(d)))].join(':')
}
