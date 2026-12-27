// 비서의 도구가 아닌 것: 에이전트에 내장된 도구와 주인이 연결한 도구
import fs from 'node:fs'
import path from 'node:path'

/** 주인이 게임에서 미리 승인할 수 있는 일의 이름. 서버(tessera의 public/js/agentdata.js)의 PRE와 같다 */
export const PRE = ['say', 'place', 'renew', 'object_edit', 'items_delete', 'screenshot', 'land_decorate', 'land_shape', 'land_music', 'land_radio', 'farm_do', 'room_furnish', 'texture_save', 'file_upload', 'WebFetch', 'file_run']

const LOOKING = new Set(['get', 'list', 'read', 'search', 'find', 'fetch', 'view', 'query'])
const DOING = new Set(['send', 'create', 'update', 'delete', 'remove', 'write', 'set', 'add', 'post', 'reply', 'forward', 'move', 'trash', 'edit', 'insert', 'append', 'upload', 'publish', 'share', 'cancel', 'run', 'execute', 'replace', 'mark'])
const plain = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_')
const wordsOf = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** 미리 승인할 수 있는 일의 이름. connections는 연결한 도구의 이름들이다. 어느 연결인지 알 수 없으면 undefined이고, 그러면 언제나 묻는다 */
export function foreignKind(tool: string, connections: string[]): string | undefined {
  if (tool === 'WebFetch') return tool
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

/** Claude Code의 파일 도구가 일하는 폴더 밖이나 비밀 파일을 보려는가. 주인의 계정을 빼앗은 사람이 스스로 승인할 수 있으므로 묻지 않고 거절한다 */
export function strays(cwd: string, tool: string, input: Record<string, unknown>): boolean {
  if (!['Read', 'Grep', 'Glob', 'LS', 'NotebookRead'].includes(tool)) return false
  const root = fs.realpathSync(cwd)
  const real = (f: string): string => { // 없는 파일은 있는 윗폴더까지만 푼다
    try { return fs.realpathSync(f) } catch {
      const up = path.dirname(f)
      return up === f ? f : path.join(real(up), path.basename(f))
    }
  }
  const base = path.resolve(root, String(input.path || '.'))
  const globs = [tool === 'Glob' && input.pattern, input.glob].filter(Boolean).map(String)
  if (globs.some(g => /(^|[\\/{,])(\.\.|~)([\\/},]|$)/.test(g))) return true
  const files = [input.file_path, input.notebook_path].filter(Boolean).map(f => path.resolve(root, String(f)))
  return [base, ...files, ...globs.map(g => path.resolve(base, g))].some(f => {
    const rel = path.relative(root, real(f))
    return rel.startsWith('..') || path.isAbsolute(rel)
      || rel.split(path.sep).some(x => /^\.(env|tessera$)/i.test(x) || /^\.?mcp\.json$/i.test(x))
  })
}
