// settings.json의 Read(경로) 규칙을 읽는다. Claude Code와 똑같이 알아듣는 모양만 받고, 뜻을 모르는 규칙이 하나라도 있으면 통째로 막는다
import path from 'node:path'
import { WINDOWS } from '../proc.ts'

export interface ReadRules {
  rule: 'allow' | 'ask' | 'deny'
  /** 막은 경로의 식. 명령의 샌드박스도 이것으로 만든다 */
  list: RegExp[]
  /** 폴더 안에서의 경로가 막혔는가. 대소문자는 가리지 않는다 */
  blocks(rel: string): boolean
}

/** 하위 폴더를 막는 Claude Code의 규칙. 바로 안의 파일은 막지 않는다. 끝을 **로 적으면 바로 안의 파일까지 막힌다. 규칙으로 적을 수 없는 경로이면 undefined */
export function flatRules(folder: string, windows = WINDOWS): string[] | undefined {
  const p = windows ? folder.replace(/^([a-z]):/i, (_, c: string) => '/' + c.toLowerCase()).replaceAll('\\', '/') : folder
  if (!/^\/[^/]/.test(p) || /[()[\]{}*?!\\\p{Cc}]/u.test(p)) return undefined
  return [...new Set([p, p.normalize('NFC'), p.normalize('NFD')])].map(x => `Read(/${x}/*/*)`) // 한글 이름은 디스크와 AI가 달리 적을 수 있다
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
