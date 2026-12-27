// settings.json의 Read(경로) 규칙을 읽는다. Claude Code와 똑같이 알아듣는 모양만 받고, 뜻을 모르는 규칙이 하나라도 있으면 통째로 막는다
import path from 'node:path'

export interface ReadRules {
  rule: 'allow' | 'ask' | 'deny'
  /** 막은 경로의 식. 명령의 샌드박스도 이것으로 만든다 */
  list: RegExp[]
  /** 폴더 안에서의 경로가 막혔는가. 대소문자는 가리지 않는다 */
  blocks(rel: string): boolean
}

const WILD: Record<string, string> = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' }
const UNKNOWN = /^[/~!]|[[\]{}\\]|(^|\/)\.\.(\/|$)/

/** Read면 undefined, Read(경로)면 그 경로 */
function reads(rules: unknown): (string | undefined)[] {
  if (!Array.isArray(rules)) return []
  return rules.flatMap(r => { const m = /^Read(?:\((.*)\))?$/s.exec(String(r)); return m ? [m[1]] : [] })
}

export function readRules(permissions: { deny?: unknown; ask?: unknown } | undefined): ReadRules {
  const list: RegExp[] = []
  for (const v of reads(permissions?.deny)) {
    if (!v || UNKNOWN.test(v)) return { rule: 'deny', list: [], blocks: () => true }
    const p = v.normalize('NFC').replace(/^\.\//, '').replace(/\/$/, '')
    const anywhere = !v.startsWith('./') && !p.includes('/') // 이름만 적은 것은 어느 폴더에 있어도 막는다
    const body = p.replace(/\*\*\/|\*\*|\*|\?|[.+^$()|]/g, x => WILD[x] ?? '\\' + x)
    list.push(new RegExp(`^${anywhere ? '(?:.*/)?' : ''}${body}(?:/.*)?$`, 'is'))
  }
  return {
    rule: reads(permissions?.ask).length ? 'ask' : 'allow',
    list,
    blocks: rel => { const f = rel.split(path.sep).join('/').normalize('NFC'); return list.some(x => x.test(f)) },
  }
}
