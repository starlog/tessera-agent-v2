// 비서가 읽을 폴더와 막을 경로, 폴더마다 허락할 일을 대시보드에서 바꾼다. 도구의 허락과 기본으로 막은 것은 여기서 바꾸지 못한다
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { within, type Asked, type Folder, type Power } from '../files.ts'
import { loadJson, saveJson } from '../store.ts'
import { ALL, ASKED, folderOf as entryOf, guard, LOCKED, strings } from './powers.ts'
import { flatRules, readRules } from './read-rules.ts'

/** 이용자가 고칠 수 있는 문제다. 글을 그대로 화면에 보인다 */
export class BadFolder extends Error {}
const bad = (why: string): never => { throw new BadFolder(why) }

const MOST = 50
const pathOf = (rule: string) => /^Read\((.*)\)$/s.exec(rule)?.[1]
/** 여기서 고칠 수 있는 규칙인가 */
const free = (rule: string) => { const v = pathOf(rule); return v !== undefined && !LOCKED.includes(v) }

export interface FolderView { folders: Folder[]; blocks: string[]; rev: string }

/** settings: 읽을 폴더와 막을 경로, store: 폴더마다 허락한 일(이 컴퓨터에만 둔다), careful: 일하는 폴더를 읽을 때 묻는가 */
export function openFolders({ settings, store, cwd, own, careful }: { settings: string; store: string; cwd: string; own: string[]; careful(): boolean }) {
  const canRun = process.platform === 'darwin'
  function look(permissions: any): FolderView {
    const can = loadJson(store) ?? {}
    const folders = strings(permissions?.additionalDirectories).map(f => entryOf(f, can, careful()))
    const blocks = strings(permissions?.deny).filter(free).map(r => pathOf(r)!)
    return { folders, blocks, rev: createHash('sha256').update(JSON.stringify([folders, blocks])).digest('hex').slice(0, 16) }
  }
  const load = () => JSON.parse(fs.readFileSync(settings, 'utf8'))

  /** 새로 여는 폴더. 링크를 풀어 진짜 자리를 적는다 */
  function folderOf(v: string): string {
    const home = fs.realpathSync.native(os.homedir()), work = fs.realpathSync.native(cwd), temp = fs.realpathSync.native(os.tmpdir()), p = v.replace(/^~(?=[\\/]|$)/, home)
    if (!path.isAbsolute(p)) bad(`${v}: /나 ~/로 시작하는 전체 경로를 적으세요`)
    let f = ''
    try { f = fs.realpathSync.native(p) } catch { /* 아래에서 알린다 */ }
    if (!f || !fs.statSync(f).isDirectory()) bad(`${v}: 폴더가 없습니다`)
    if (within(f, home) || path.parse(f).root === f) bad(`${v}: 너무 넓습니다. 필요한 폴더만 적으세요`) // Windows에는 홈이 없는 드라이브도 있다
    if (f.split(path.sep).some(x => x.startsWith('.')) || within(path.join(home, 'Library'), f) || (within(path.join(home, 'AppData'), f) && !within(temp, f))) bad(`${v}: 숨은 폴더와 Library, AppData에는 열쇠와 앱의 자료가 있어 열 수 없습니다`)
    if (within(work, f)) bad(`${v}: 일하는 폴더 안은 이미 읽을 수 있습니다`)
    if (within(f, work)) bad(`${v}: 일하는 폴더를 품은 폴더는 열 수 없습니다`)
    return f
  }
  /** Claude Code와 이 프로그램이 똑같이 알아듣는 것만 받는다 */
  function blockOf(v: string, folders: string[]): string {
    if (/[()\p{Cc}]/u.test(v) || v.startsWith('./') || readRules({ deny: [`Read(${v})`] }).rule === 'deny') bad(`${v}: 폴더 안에서의 경로로 적으세요. /, ~, ./로 시작하거나 .., 괄호, !를 쓸 수 없습니다 (예: data/**)`)
    const head = v.replace(/^(\*\*\/)+/, '').split('/')
    const at = head.length > 1 && folders.find(f => path.basename(f) === head[0] && !fs.existsSync(path.join(f, head[0])))
    if (at) bad(`${v}: 앞의 ${head[0]}/를 빼세요. ${at} 안에서의 경로를 적어야 막힙니다`)
    return v
  }
  function blocksOf(v: unknown): string[] {
    if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) return bad('막을 경로을 읽을 수 없습니다')
    const L = [...new Set(v.map((x: string) => x.trim()).filter(Boolean))]
    return L.length > MOST ? bad(`막을 경로은 ${MOST}개까지 적을 수 있습니다`) : L
  }

  return {
    view() {
      try { return { ...look(load().permissions), work: cwd, locked: LOCKED, canRun, file: settings } } catch (e) { return { error: `${settings}을 읽을 수 없습니다: ${(e as Error).message}` } }
    },
    save(a: Record<string, unknown>): FolderView {
      const all = load(), p = (all.permissions ??= {}), now = look(p), strong = guard(own)
      if (a.rev !== now.rev) bad('그사이 설정이 바뀌었습니다. 되돌리기를 누르고 다시 하세요')
      if (!Array.isArray(a.folders) || a.folders.some(x => typeof x?.path !== 'string' || !Array.isArray(x.can) || x.can.some((k: Power) => !ALL.includes(k)) || !Array.isArray(x.ask) || x.ask.some((k: Asked) => !ASKED.includes(k)) || [x.flat, x.autoRun].some(v => !['undefined', 'boolean'].includes(typeof v)))) bad('폴더를 읽을 수 없습니다')
      const next = new Map<string, Folder>()
      for (const x of a.folders as Folder[]) {
        const v = x.path.trim()
        if (!v) continue
        const f = !x.can.length && now.folders.some(o => o.path === v) ? v : folderOf(v) // 이미 적힌 것은 지금 없는 폴더라도 그대로 둘 수 있다
        if (next.has(f)) bad(`${v}: 두 번 적었습니다`)
        if (x.can.length && !strong(f)) bad(`${f}: 비서의 프로그램이나 설정이 있는 곳이라 읽기만 허락할 수 있습니다`)
        if (x.can.includes('run') && !canRun) bad('실행하기는 macOS에서만 됩니다')
        if (x.flat && !flatRules(f)) bad(`${f}: 이름에 괄호나 *, ?, ! 같은 기호가 있는 폴더와 네트워크 폴더에서는 하위 폴더를 막을 수 없습니다`)
        next.set(f, { path: f, can: ALL.filter(k => x.can.includes(k)), ask: ASKED.filter(k => x.ask.includes(k)), ...(x.flat && { flat: true }), ...(x.autoRun && x.can.includes('run') && { autoRun: true }) })
      }
      if (next.size > MOST) bad(`폴더는 ${MOST}개까지 적을 수 있습니다`)
      for (const a of next.values()) for (const b of next.values()) if (a.flat && a !== b && (within(a.path, b.path) || within(b.path, a.path))) bad(`${a.path}: 하위 폴더를 막으려면 ${b.path}와 겹치지 않아야 합니다. 둘 가운데 하나를 빼세요`)
      // 바깥 폴더의 허락으로 안쪽도 할 수 있으므로, 안쪽을 더 막은 것처럼 보이게 두지 않는다
      const rank = (x: Folder, k: Asked | 'run') => (k !== 'read' && !x.can.includes(k) ? 0 : (k === 'run' ? !x.autoRun : x.ask.includes(k)) ? 1 : 2)
      for (const a of next.values()) for (const b of next.values()) if (a !== b && within(a.path, b.path) && ([...ASKED, 'run'] as const).some(k => rank(b, k) < rank(a, k))) bad(`${b.path}: 바깥의 ${a.path}에서 허용한 일을 여기서 더 막을 수 없습니다. 바깥 폴더를 좁히거나 막을 경로에 적으세요`)
      const folders = [...next.keys()], blocks = blocksOf(a.blocks).map(v => (now.blocks.includes(v) ? v : blockOf(v, folders)))

      p.additionalDirectories = folders
      p.deny = [...strings(p.deny).filter(r => !free(r)), ...blocks.map(v => `Read(${v})`)]
      for (const v of LOCKED) if (!p.deny.includes(`Read(${v})`)) p.deny.push(`Read(${v})`) // 기본으로 막은 것은 늘 있어야 한다
      p.blockReadsOutsideWorkingDirectories = true
      const real = fs.realpathSync(settings)
      saveJson(real, all, { mode: fs.statSync(real).mode & 0o777, pretty: true })
      saveJson(store, Object.fromEntries([...next].map(([f, { path: _, ...x }]) => [f, x])))
      return look(p)
    },
  }
}
export type Folders = ReturnType<typeof openFolders>
