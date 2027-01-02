// 주인이 허락한 폴더에 쓰고, 지우고, 명령을 실행한다. 대시보드에서 체크한 폴더 안에서만 된다
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readRules, type ReadRules } from './policy/read-rules.ts'
import { redact } from './policy/redact.ts'
import { WINDOWS } from './proc.ts'
import { t } from './words.ts'

/** 할 수 없는 일이다. AI에게 까닭과 고칠 것을 알린다 */
export class BadFile extends Error {}

export type Power = 'write' | 'delete' | 'run'
/** 할 때마다 물을 수 있는 일. 실행하기는 Folder.autoRun에 따로 적는다 */
export type Asked = 'read' | 'write' | 'delete'
/** ask: 하기 전에 대시보드에서 묻는 일. flat: 하위 폴더는 막고 바로 안의 파일만 쓴다. autoRun: 명령을 묻지 않고 실행한다. 늘 묻던 때에 적은 설정이 허용으로 읽히지 않게, 없으면 묻는다 */
export interface Folder { path: string; can: Power[]; ask: Asked[]; flat?: boolean; autoRun?: boolean }
/** 부를 때마다 새로 읽는다. 주인이 허락을 거두면 바로 따른다 */
export type Powers = () => { folders: Folder[]; blocks: string[] }

export interface RunResult { exit: number | null; stopped?: string; note?: string; output: string }
/** bases: root와 겹치는 폴더들. 막은 경로는 폴더마다 그 안에서의 경로로 따진다. shut: 전체 경로가 막혔는가 */
interface Spot { root: string; can: Power[]; file: string; rel: string; blocks: string[]; bases: string[]; flats: string[]; shut(file: string): boolean }

const WORD: Record<Power, string> = { write: '쓰기', delete: '지우기', run: '실행하기' }
const BIG = 1e6, SHOWN = 12000
/** 나중에 주인의 프로그램이나 AI가 저절로 읽어 실행하거나 따르는 것. 읽을 수는 있고 바꾸지는 못한다. 소문자로 적는다 */
const INNER = ['.git', '.claude', '.vscode', '.tessera', '.husky', '.envrc', '.github', '.cursor', '.idea', 'claude.md', 'agents.md']
const SECRET = ['**/.env', '**/.env.*', '**/mcp.json', '**/.mcp.json']

const no = (why: string): never => { throw new BadFile(why) }
const statOf = (f: string) => fs.statSync(f, { throwIfNoEntry: false })
const linkStatOf = (f: string) => fs.lstatSync(f, { throwIfNoEntry: false })
const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code

/** a가 b이거나 b를 품는다 */
export function within(a: string, b: string): boolean {
  const r = path.relative(a, b)
  return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r))
}

/** 하위 폴더를 막은 폴더의 하위 폴더이거나 그 안의 것인가. file은 진짜 자리다 */
export const below = (folders: Folder[], file: string): boolean => folders.some(({ path: p, flat }) =>
  flat && p !== file && within(p, file) && (path.relative(p, file).includes(path.sep) || !!linkStatOf(file)?.isDirectory()))

/** Windows에서 열어 보기만 해도 위험하거나, 적힌 글자와 다른 파일을 가리키는 경로인가. 디스크를 보지 않고 글자만 본다.
 * \\서버\폴더는 여는 순간 로그인 정보를 그 서버에 보낼 수 있다. 이름:흐름과, 점이나 빈칸으로 끝나는 이름은 막은 이름을 달리 적은 것일 수 있다 */
export function strange(file: string, roots: string[], windows = WINDOWS): boolean {
  if (!windows) return false
  const { resolve, relative, isAbsolute } = path.win32, f = resolve(file)
  const inside = (r: string) => { const x = relative(r, f); return !/^\.\.(\\|$)/.test(x) && !isAbsolute(x) }
  if (f.startsWith('\\\\') && !roots.some(inside)) return true
  return f.replace(/^[a-z]:/i, '').includes(':') || f.split('\\').some(x => /[. ]$/.test(x))
}

function rulesOf(blocks: string[]): ReadRules {
  const all = [...blocks, ...SECRET].flatMap(v => (v.endsWith('/**') ? [v, v.slice(0, -3)] : [v])) // data/**는 data 폴더 자체도 막는다
  return readRules({ deny: all.map(v => `Read(${v})`) })
}

/** 막은 것을 품은 폴더들의 식. 이것의 이름을 바꾸거나 옮기면 막은 것이 다른 경로로 나온다 */
function holdersOf(blocks: string[]): string[] {
  const up = blocks.flatMap(v => { const L = v.replace(/^\.\//, '').split('/').filter(Boolean); return L.slice(1).map((_, i) => L.slice(0, i + 1)) }).filter(L => L.some(x => x !== '**'))
  return readRules({ deny: [...new Set(up.map(L => `Read(./${L.join('/')})`))] }).list.map(x => x.source.replace(/\(\?:\\\/\.\*\)\?\$$/, '$')) // 안에 든 것까지 막지는 않는다
}

/** 바로가기를 풀어 진짜 자리를 찾는다. 없는 파일은 있는 윗폴더까지 푼다 */
function real(given: unknown): string {
  if (typeof given !== 'string' || !path.isAbsolute(given) || given.includes('\0')) return no('전체 경로를 적으세요')
  const p = path.resolve(given)
  const go = (f: string): string => {
    let there = true
    try { fs.lstatSync(f) } catch (e) {
      if (codeOf(e) !== 'ENOENT') return no(`${p}: 열 수 없습니다`)
      there = false
    }
    if (!there) return path.join(go(path.dirname(f)), path.basename(f))
    try { return fs.realpathSync.native(f) } catch { return no(`${p}: 끊긴 바로가기입니다`) } // 어디로 갈지 모르므로 받지 않는다
  }
  return go(p)
}

// ---------- 명령을 가두는 규칙(macOS sandbox) ----------
function quote(s: string): string {
  if (/["\\\p{Cc}]/u.test(s)) no(`${s}: 이름에 따옴표나 \\가 있는 폴더에서는 실행할 수 없습니다`)
  return `"${s}"`
}
const plain = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const anyCase = (s: string) => s.replace(/\\.|\[\^\/\]|\p{L}/gu, x =>
  (x.length > 1 || x.toLowerCase() === x.toUpperCase() ? x : `[${x.toLowerCase()}${x.toUpperCase()}]`))

interface Cage { root: string; can: Power[]; blocks: string[]; bases: string[]; flats: string[]; tmp: string; bins: string[]; secret: string[] }

// 뒤의 규칙이 앞의 것을 이긴다. 다만 file-read-data처럼 좁은 이름은 file-read*보다 앞서므로 늘 함께 적는다
function profile({ root, can, blocks, bases, flats, tmp, bins, secret }: Cage): string {
  const rules = rulesOf(blocks)
  if (rules.rule === 'deny') no('settings.json에 뜻을 모르는 Read 규칙이 있어 실행할 수 없습니다')
  for (const b of [root, ...bases]) quote(b)
  const sub = (f: string) => `(subpath ${quote(f)})`, re = (s: string) => `(regex #"${s}")`
  const home = fs.realpathSync.native(os.homedir()), at = `^${plain(root)}/`
  const each = (sources: string[]) => bases.flatMap(b => sources.map(s => re(`^${plain(b)}/` + anyCase(s.slice(1).replaceAll('(?:', '(').replaceAll('\\/', '/')))))
  const shut = each(rules.list.map(x => x.source)), inside = bases.filter(b => b !== root && within(root, b))
  const held = [...each(holdersOf(blocks)), ...inside.flatMap(b => { const L = []; for (let d = b; d !== root; d = path.dirname(d)) L.push(`(literal ${quote(d)})`); return L })]
  const inner = INNER.map(x => re(`${at}(.*/)?${anyCase(plain(x))}(/.*)?$`))
  const under = flats.flatMap(b => [re(`^${plain(b)}/[^/]+/`), `(require-all (vnode-type DIRECTORY) ${re(`^${plain(b)}/[^/]+$`)})`]) // 하위 폴더 자체도 막아야 이름을 바꾸거나 옮겨서 읽지 못한다
  const change = can.includes('write')
    ? [`(allow file-write* file-write-unlink ${sub(root)})`, ...(can.includes('delete') ? [] : [`(deny file-write-unlink ${sub(root)})`])]
    : can.includes('delete') ? [`(allow file-write-unlink ${sub(root)})`] : []
  return [
    '(version 1)',
    '(allow default)',
    '(deny mach-lookup)',
    '(deny appleevent-send)',
    '(deny job-creation)',
    '(deny process-info* (target others))',
    '(deny signal)',
    '(allow signal (target same-sandbox))',
    '(deny network-outbound)', // localhost도 막는다. 대시보드에 닿으면 제 허락을 넓힐 수 있는데, 포트 하나만 막는 규칙은 가끔 뚫린다
    `(deny file-read-data ${sub(home)} (subpath "/Users") (subpath "/Volumes") (subpath "/private/tmp") (subpath "/private/var/folders"))`,
    '(deny file-write*)',
    ...bins.map(b => `(allow file-read* file-read-data ${sub(b)})`),
    '(allow file-write* (literal "/dev/null") (regex #"^/dev/tty"))',
    `(allow file-read* file-read-data file-write* file-write-unlink ${sub(tmp)})`,
    `(allow file-read* file-read-data ${sub(root)})`,
    ...change,
    `(deny file-write* file-write-unlink ${inner.join(' ')})`,
    `(deny file-write-unlink ${[`(literal ${quote(root)})`, ...held].join(' ')})`,
    `(deny file-read* file-read-data file-write* file-write-unlink ${[...shut, ...under, ...secret.map(sub)].join(' ')})`,
  ].join('\n')
}

/** 명령이 쓸 프로그램의 자리. 개인 폴더 안의 것은 읽게 하지 않는다 */
function programs(): { PATH: string; bins: string[] } {
  const node = path.dirname(fs.realpathSync.native(process.execPath))
  const dirs = [...new Set([node, ...(process.env.PATH ?? '').split(':').filter(d => path.isAbsolute(d))])]
  const found = dirs.flatMap(d => { try { return [fs.realpathSync.native(d)] } catch { return [] } })
  const bins = [...new Set([path.basename(node) === 'bin' ? path.dirname(node) : node, ...found])]
  return { PATH: dirs.join(':'), bins: bins.filter(d => !/["\\]/.test(d) && !within(d, os.homedir())) }
}

function runCaged(command: string, cwd: string, rules: string, env: Record<string, string>, limit: number, signal?: AbortSignal): Promise<RunResult> {
  return new Promise((ok, fail) => {
    const p = spawn('/usr/bin/sandbox-exec', ['-p', rules, '/bin/sh', '-c', command], { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', cut = false, why: string | undefined
    const end = () => { if (p.pid) try { process.kill(-p.pid, 'SIGKILL') } catch { /* 이미 끝남 */ } }
    const stop = () => { why ??= '멈췄습니다'; end() }
    const timer = setTimeout(() => { why = '시간이 다 되어 멈췄습니다'; end() }, limit)
    const clean = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop) }
    for (const s of [p.stdout, p.stderr]) {
      s.setEncoding('utf8')
      s.on('data', (d: string) => { out += d; if (out.length > SHOWN * 2) { out = out.slice(-SHOWN); cut = true } })
    }
    signal?.addEventListener('abort', stop, { once: true })
    if (signal?.aborted) stop()
    p.on('error', e => { clean(); fail(new BadFile(`실행하지 못했습니다: ${e.message}`)) })
    p.on('exit', () => { // 뒤에 남긴 프로그램도 끝낸다
      end()
      setTimeout(() => { p.stdout.destroy(); p.stderr.destroy() }, 500).unref()
    })
    p.on('close', code => {
      clean()
      if (out.length > SHOWN) { out = out.slice(-SHOWN); cut = true }
      ok({ exit: code, ...(why && { stopped: why }), ...(cut && { note: '앞부분은 잘랐습니다' }), output: redact(out) })
    })
  })
}

/** trash: 바꾸거나 지우기 전의 것을 둘 곳. secret: 명령이 읽지도 쓰지도 못할 곳 */
export function openFiles({ powers, trash, secret = [] }: { powers: Powers; trash: string; secret?: string[] }) {
  /** 허락한 폴더 안의, 막지 않은 자리만 연다 */
  function open(given: unknown, need: Power): Spot {
    const { folders, blocks } = powers()
    if (typeof given === 'string' && strange(given, folders.map(x => x.path))) no('막아 둔 경로입니다')
    const file = real(given)
    const able = folders.filter(x => x.can.includes(need)), fits = able.filter(x => within(x.path, file))
    const folder = (need === 'run' && fits.find(x => x.autoRun)) || fits[0] // 묻지 않는 명령은 그것을 허용한 폴더에 가둔다. 묻기로 한 바깥 폴더에는 닿지 못한다
    if (!folder) return no(`${WORD[need]}가 허락된 폴더가 아닙니다. ${able.length ? `되는 곳: ${able.map(x => x.path).join(', ')}` : '주인이 대시보드의 권한에서 폴더에 허락해야 합니다'}`)
    const rel = path.relative(folder.path, file), rules = rulesOf(blocks)
    const bases = folders.map(x => x.path).filter(b => within(b, folder.path) || within(folder.path, b))
    const shut = (f: string) => bases.some(b => b !== f && within(b, f) && rules.blocks(path.relative(b, f))) || path.relative(folder.path, f).split(path.sep).some(s => INNER.includes(s.toLowerCase()))
    if (below(folders, file)) no('하위 폴더는 막혀 있습니다. 주인이 허락한 폴더 바로 안의 파일만 쓸 수 있습니다')
    if (shut(file)) no('막아 둔 경로입니다')
    return { root: folder.path, can: folder.can, file, rel, blocks, bases, flats: folders.filter(x => x.flat && bases.includes(x.path)).map(x => x.path), shut }
  }
  /** 바로가기이면 그것이 있는 자리 */
  function linkAt(given: unknown): string | undefined {
    if (typeof given !== 'string' || !path.isAbsolute(given) || strange(given, powers().folders.map(x => x.path))) return undefined
    const p = path.resolve(given)
    return linkStatOf(p)?.isSymbolicLink() ? p : undefined
  }

  function trashSpot(f: string): string {
    fs.mkdirSync(trash, { recursive: true, mode: 0o700 })
    const dir = path.join(trash, new Date().toISOString().replace(/[:.]/g, '-'))
    return path.join(fs.mkdtempSync(dir + '-'), path.basename(f))
  }
  function moveToTrash(f: string): string {
    const at = trashSpot(f)
    try { fs.renameSync(f, at) } catch (e) {
      if (codeOf(e) !== 'EXDEV') throw e // 다른 디스크면 복사하고 지운다
      fs.cpSync(f, at, { recursive: true, verbatimSymlinks: true })
      fs.rmSync(f, { recursive: true })
    }
    return at
  }

  // canPut, spotOf, swapped, doomed는 보기만 하고 바꾸지 않는다. 승인을 묻기 전(check)과 실제로 할 때 모두 지난다
  function canPut(o: Spot, text: string) {
    if (!o.rel) no('파일의 경로를 적으세요')
    if (Buffer.byteLength(text) > BIG) no('1MB까지 쓸 수 있습니다')
    const st = statOf(o.file)
    if (st && !st.isFile()) no('파일이 아닙니다')
    return st
  }
  function put(o: Spot, text: string): { path: string; before?: string } {
    const st = canPut(o, text)
    let before: string | undefined
    if (st) { before = trashSpot(o.file); fs.copyFileSync(o.file, before) }
    fs.mkdirSync(path.dirname(o.file), { recursive: true })
    fs.writeFileSync(o.file, text)
    return { path: o.file, ...(before && { before }) }
  }

  function toWrite(a: { path: string; content: string }): Spot {
    if (typeof a.content !== 'string') no('content에 글을 적으세요')
    return open(a.path, 'write')
  }
  function toEdit(a: { path: string; old: string; new: string }): Spot {
    const o = open(a.path, 'write'), st = statOf(o.file)
    if (!st?.isFile() || st.size > BIG) no('1MB까지의 있는 글 파일만 고칠 수 있습니다')
    if (typeof a.old !== 'string' || !a.old || typeof a.new !== 'string') no('old와 new를 적으세요')
    return o
  }
  function swapped(o: Spot, a: { old: string; new: string }): string {
    const bytes = fs.readFileSync(o.file), text = bytes.toString('utf8')
    if (!Buffer.from(text).equals(bytes) || text.includes('\0')) no('글 파일이 아닙니다')
    const n = text.split(a.old).length - 1
    if (n !== 1) no(n ? `old가 ${n}곳에 있습니다. 한 곳만 맞게 길게 적으세요` : 'old가 파일에 없습니다. 파일을 다시 읽으세요')
    const i = text.indexOf(a.old)
    return text.slice(0, i) + a.new + text.slice(i + a.old.length)
  }
  function doomed(given: string): string {
    // 바로가기는 가리키는 것이 아니라 그것만 지운다
    const link = linkAt(given), o = open(link ? path.dirname(link) : given, 'delete')
    const file = link ? path.join(o.file, path.basename(link)) : o.file, rel = path.relative(o.root, file)
    if (!rel) no('폴더 전체는 지울 수 없습니다')
    if (o.shut(file)) no('막아 둔 경로입니다')
    const st = linkStatOf(file)
    if (!st) return no('파일이 없습니다')
    const look = (dir: string, at: string): void => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const q = path.join(at, e.name)
        if (o.shut(path.join(dir, e.name))) no(`안에 막아 둔 ${q}이(가) 있어 지울 수 없습니다`)
        if (e.isDirectory()) look(path.join(dir, e.name), q)
      }
    }
    if (st.isDirectory()) look(file, rel)
    return file
  }

  function place(a: { dir: string; command: string }): Spot {
    const o = open(a.dir, 'run')
    if (!statOf(o.file)?.isDirectory()) no('dir에는 있는 폴더를 적습니다')
    // 보이지 않는 글자가 있으면 승인 화면에서 본 것과 다른 일을 할 수 있다
    if (typeof a.command !== 'string' || !a.command.trim() || /[^\P{C}\n\t]/u.test(a.command)) no('실행할 명령을 보이는 글자로만 적으세요')
    return o
  }

  return {
    /** 이 자리에 하기 전에 물어야 하는가. 폴더가 겹치면 바깥에서 허용한 것을 따른다(그 폴더의 허락으로 할 수 있기 때문이다) */
    asks(given: unknown, need: 'write' | 'delete'): boolean {
      const link = need === 'delete' ? linkAt(given) : undefined // 바로가기는 그것만 지우므로 있는 자리를 본다
      const { file } = open(link ? path.dirname(link) : given, need)
      return powers().folders.filter(x => x.can.includes(need) && within(x.path, file)).every(x => x.ask.includes(need))
    },

    /** 이 폴더에서 명령을 실행하기 전에 물어야 하는가 */
    asksRun(dir: unknown): boolean {
      const { root } = open(dir, 'run')
      return !powers().folders.some(x => x.path === root && x.can.includes('run') && x.autoRun)
    },

    /** 명령을 실행하기 전에 승인 화면에 보일 글 */
    ask(a: { dir: string; command: string }, tr = (key: string, ...v: unknown[]): string => t('ko', key, ...v)): string {
      const o = place(a), may = (k: Power, yes: string, no: string) => tr(o.can.includes(k) ? yes : no)
      return `${tr('이 컴퓨터에서 명령을 실행합니다. 폴더 밖에 쓰기와 네트워크는 막혀 있습니다.')}\n${tr('폴더: {0}', o.file)}\n${tr('폴더 안 파일: {0}, {1}', may('write', '바꿀 수 있음', '바꿀 수 없음'), may('delete', '지울 수 있음', '지울 수 없음'))}\n\n${a.command}`
    },

    write(a: { path: string; content: string }) {
      return put(toWrite(a), a.content)
    },

    edit(a: { path: string; old: string; new: string }) {
      const o = toEdit(a)
      return put(o, swapped(o, a))
    },

    remove(a: { path: string }): { deleted: string; kept: string } {
      const file = doomed(a.path)
      return { deleted: file, kept: moveToTrash(file) }
    },

    /** 안 될 일이면 승인을 묻기 전에 까닭을 던진다. 아무것도 바꾸지 않는다 */
    check: {
      write(a: { path: string; content: string }): void { canPut(toWrite(a), a.content) },
      edit(a: { path: string; old: string; new: string }): void {
        const o = toEdit(a)
        // 읽기도 묻는 폴더이면 old가 있는지 미리 말하지 않는다. 묻지 않고 파일의 내용을 알아낼 수 있다
        if (!powers().folders.some(x => within(x.path, o.file) && x.ask.includes('read'))) canPut(o, swapped(o, a))
      },
      remove(a: { path: string }): void { doomed(a.path) },
    },

    /** minutes: 0.05~10. 적지 않으면 5분 */
    async run(a: { dir: string; command: string; minutes?: number }, signal?: AbortSignal): Promise<RunResult> {
      if (process.platform !== 'darwin') no('명령 실행은 macOS에서만 됩니다')
      const o = place(a), limit = Math.min(10, Math.max(0.05, Number(a.minutes) || 5)) * 60_000
      const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'tessera-run-')))
      try {
        const { PATH, bins } = programs()
        const rules = profile({ root: o.root, can: o.can, blocks: o.blocks, bases: o.bases, flats: o.flats, tmp, bins, secret })
        // 키와 토큰은 넘기지 않는다
        const env = { PATH, HOME: tmp, TMPDIR: tmp, npm_config_cache: path.join(tmp, 'npm'), npm_config_update_notifier: 'false', LANG: 'ko_KR.UTF-8', CI: '1' }
        return await runCaged(a.command, o.file, rules, env, limit, signal)
      } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
    },
  }
}
