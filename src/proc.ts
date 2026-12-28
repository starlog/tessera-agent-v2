// 다른 프로그램을 켜고, 그것이 켠 것까지 함께 끈다. macOS와 Linux는 프로세스 그룹으로, Windows는 taskkill로 한다
import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'

export const WINDOWS = process.platform === 'win32'

/** 데스크톱 앱에서는 execPath가 Node가 아니라 Electron이다. 이것이 있어야 Node처럼 돈다. 다른 프로그램에 번지지 않게 필요한 곳에만 준다 */
export const AS_NODE: Record<string, string> = process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}

/** 함께 끌 수 있게 켜는 방법. Windows에서는 detached가 콘솔 창을 띄우므로 쓰지 않는다 */
export const GROUP = { detached: !WINDOWS, windowsHide: true }

/** 켤 프로그램. .js와 .mjs는 이 프로그램을 돌리는 Node로 켠다. Windows에서는 스크립트를 바로 실행할 수 없다 */
export function launch(bin: string, args: string[], env: Record<string, string>): { bin: string; args: string[]; env: Record<string, string> } {
  return /\.[cm]?js$/i.test(bin) ? { bin: process.execPath, args: [bin, ...args], env: { ...env, ...AS_NODE } } : { bin, args, env }
}

/** GROUP으로 켠 프로그램과 그 자손을 끈다. Windows에는 부탁하는 신호가 없어 무엇을 주든 바로 끈다 */
export function killTree(p: ChildProcess, signal: 'SIGTERM' | 'SIGKILL'): void {
  if (!p.pid || p.exitCode !== null || p.signalCode !== null) return // 이미 꺼졌으면 같은 번호를 다른 프로그램이 쓸 수 있다
  if (!WINDOWS) {
    try { process.kill(-p.pid, signal) } catch { /* 이미 끝남 */ }
    return
  }
  const taskkill = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe') // 같은 이름의 다른 프로그램을 켜지 않게 한다
  spawn(taskkill, ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => { p.kill() })
}
