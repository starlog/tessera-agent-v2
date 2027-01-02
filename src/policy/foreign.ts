// 비서의 도구가 아닌 것: 에이전트에 내장된 도구와 주인이 연결한 도구
import fs from 'node:fs'
import path from 'node:path'
import { below, strange, within, type Folder } from '../files.ts'

/** 주인이 게임에서 미리 승인할 수 있는 일의 이름. 세계의 일만 있다. 이 컴퓨터와 웹, 연결의 일은 대시보드의 접근 수준에서 고른다. 서버(tessera의 public/js/agentdata.js)의 PRE와 같다 */
export const PRE = ['say', 'place', 'renew', 'object_edit', 'items_delete', 'screenshot', 'land_decorate', 'land_shape', 'land_return', 'land_music', 'land_radio', 'farm_do', 'room_furnish', 'texture_save']

const LOOKING = new Set(['get', 'list', 'read', 'search', 'find', 'fetch', 'view']) // query는 넣지 않는다. SQL처럼 바꾸는 말도 받는 도구가 많다
const DOING = new Set(['send', 'create', 'update', 'delete', 'remove', 'write', 'set', 'add', 'post', 'reply', 'forward', 'move', 'trash', 'edit', 'insert', 'append', 'upload', 'publish', 'share', 'cancel', 'run', 'execute', 'replace', 'mark',
  'archive', 'unarchive', 'purge', 'drop', 'reset', 'clear', 'exec', 'wipe', 'erase', 'destroy', 'truncate', 'upsert', 'patch', 'put', 'modify', 'rename', 'restore', 'revoke', 'grant', 'approve', 'reject', 'decline', 'invite', 'kick', 'ban',
  'enable', 'disable', 'install', 'uninstall', 'deploy', 'merge', 'submit', 'ack', 'acknowledge', 'subscribe', 'unsubscribe', 'apply', 'restart', 'empty', 'flush', 'kill', 'terminate', 'pop', 'consume'])
export const plain = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_')
const wordsOf = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** 어느 연결의 읽기인지 바꾸기인지. connections는 연결한 도구의 이름들이다. 어느 연결인지 알 수 없으면 undefined이고, 그러면 막는다 */
export function foreignKind(tool: string, connections: string[]): string | undefined {
  const rest = /^mcp__(?:claude_ai_)?(.+)$/s.exec(tool)?.[1]
  const from = rest ? connections.filter(n => rest.startsWith(plain(n) + '__')) : []
  if (!rest || from.length !== 1) return undefined
  const name = from[0]!, own = new Set(wordsOf(name)), words = wordsOf(rest.slice(plain(name).length + 2))
  while (words[0] !== undefined && own.has(words[0])) words.shift()
  const looks = LOOKING.has(words[0] ?? '') && !words.some(x => DOING.has(x)) // 읽기인지 분명하지 않으면 바꾸는 일로 본다
  return `${looks ? 'read' : 'write'}:${name}`
}

const NAMES: Record<string, string> = { Read: '파일 읽기', Grep: '파일 찾기', Glob: '파일 찾기', WebSearch: '웹 검색', WebFetch: '웹 읽기', Bash: '명령 실행', Agent: '나눠서 조사' }
export const foreignTitle = (tool: string): string => (Object.hasOwn(NAMES, tool) ? NAMES[tool]! : tool.replace(/^mcp__(claude_ai_)?/, ''))

export const READING = ['Read', 'Grep', 'Glob', 'LS', 'NotebookRead']
const real = (f: string): string => { // 없는 파일은 있는 윗폴더까지만 푼다
  try { return fs.realpathSync(f) } catch {
    const up = path.dirname(f)
    return up === f ? f : path.join(real(up), path.basename(f))
  }
}
/** 파일 도구가 보려는 자리들. 글자로만 푼 것이다 */
function spots(root: string, tool: string, input: Record<string, unknown>): { at: string[]; globs: string[] } {
  const base = path.resolve(root, String(input.path || '.'))
  const globs = [tool === 'Glob' && input.pattern, input.glob].filter(Boolean).map(String)
  const files = [input.file_path, input.notebook_path].filter(Boolean).map(f => path.resolve(root, String(f)))
  return { at: [base, ...files, ...globs.map(g => path.resolve(base, g))], globs }
}
/** 묻지 않고 읽어도 되는 폴더(open) 안만 보는가. 먼저 strays로 밖을 보지 않는지 확인한다 */
export function calm(cwd: string, tool: string, input: Record<string, unknown>, open: string[]): boolean {
  const roots = open.flatMap(d => { try { return [fs.realpathSync(d)] } catch { return [] } })
  const file = input.file_path ?? input.notebook_path, at = spots(fs.realpathSync(cwd), tool, input).at.map(real)
  return (file ? at.slice(1) : at).every(f => roots.some(r => within(r, f)))
}
/** 하위 폴더를 막은 폴더의 하위 폴더를 보려는가. 찾는 식(glob)에 걸리는 것은 엔진의 규칙(Reach.flat)이 거른다 */
export function dives(cwd: string, tool: string, input: Record<string, unknown>, folders: Folder[]): boolean {
  if (!READING.includes(tool)) return false
  const { at, globs } = spots(fs.realpathSync(cwd), tool, input), flat = folders.filter(f => f.flat).map(f => ({ ...f, path: real(f.path) }))
  return at.slice(0, at.length - globs.length).map(real).some(f => below(flat, f))
}
/** Claude Code의 파일 도구가 허락한 폴더(일하는 폴더와 more) 밖이나 비밀 파일을 보려는가. blocks는 settings.json에서 막은 경로인지 본다. 주인의 계정을 빼앗은 사람이 스스로 승인할 수 있으므로 묻지 않고 거절한다 */
export function strays(cwd: string, tool: string, input: Record<string, unknown>, more: string[] = [], blocks: (rel: string) => boolean = () => false): boolean {
  if (!READING.includes(tool)) return false
  const root = fs.realpathSync(cwd), roots = [root, ...more.flatMap(d => { try { return [fs.realpathSync(d)] } catch { return [] } })]
  const { at: all, globs } = spots(root, tool, input)
  if (all.some(f => strange(f, [cwd, ...more, ...roots]))) return true // 진짜 자리를 찾으려고 열어 보기 전에 거른다
  if (globs.some(g => /(^|[\\/{,])(\.\.|~)([\\/},]|$)/.test(g))) return true
  return all.map(real).some(at => { // 폴더가 겹치면 어느 폴더에서 보든 막힌 것을 막는다
    const rels = roots.filter(r => within(r, at)).map(r => path.relative(r, at))
    return !rels.length || rels.some(rel => (rel !== '' && blocks(rel))
      || rel.split(path.sep).some(x => /^\.(env|tessera$)/i.test(x) || /^\.?mcp\.json$/i.test(x)))
  })
}
