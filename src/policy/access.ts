// 접근 수준. 비서가 세계 밖(이 컴퓨터의 파일, 웹, 연결한 도구)에 닿아도 되는지 정한다. 이 컴퓨터의 대시보드에서만 바꾼다.
// 게임 서버가 보낸 것이나 비서의 도구로는 바뀌지 않는다. 파일을 읽지 못하거나 모르는 값이 있으면 막은 것으로 본다
import { ai, type Tongue } from '../aiwords.ts'
import { loadJson, saveJson } from '../store.ts'
import { foreignKind } from './foreign.ts'

/** off: 막기, ask: 묻고 허용, allow: 허용 */
export type Level = 'off' | 'ask' | 'allow'
export interface Access {
  /** basic이면 아래에 무엇이 적혀 있든 세계의 도구만 쓴다 */
  level: 'basic' | 'custom'
  /** off이면 어느 폴더도 쓰지 않는다. ask와 allow는 일하는 폴더를 읽을 때의 것이고, 더한 폴더는 powers.json에 따로 적는다 */
  files: Level
  search: Level
  fetch: Level
  /** 연결한 도구(MCP)의 이름 → 읽기와 바꾸기 */
  links: Record<string, { read: Level; write: Level }>
}
/** 이용자가 고칠 수 있는 문제다. 글을 그대로 화면에 보인다 */
export class BadAccess extends Error {}

export const BASIC: Access = Object.freeze({ level: 'basic', files: 'off', search: 'off', fetch: 'off', links: Object.freeze({}) })
const LEVELS: unknown[] = ['off', 'ask', 'allow'], MOST = 200
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const levelOf = (v: unknown): Level => (LEVELS.includes(v) ? v as Level : 'off')

function read(v: unknown): Access {
  if (!isObj(v)) return BASIC
  const links = Object.fromEntries(Object.entries(isObj(v.links) ? v.links : {}).filter(([, x]) => isObj(x)).map(([k, x]) => [k, { read: levelOf((x as any).read), write: levelOf((x as any).write) }]))
  return { level: v.level === 'custom' ? 'custom' : 'basic', files: v.files === true ? 'allow' : levelOf(v.files), search: levelOf(v.search), fetch: levelOf(v.fetch), links }
}

export function openAccess(file: string) {
  function view(): Access { try { return read(loadJson(file)) } catch { return BASIC } }
  return {
    /** 화면에 보일 것. 기본 수준이어도 맞춤에서 골라 둔 것이 남아 있다 */
    view,
    /** 지금 할 수 있는 것. 부를 때마다 읽는다 */
    now(): Access { const a = view(); return a.level === 'custom' ? a : BASIC },
    save(a: Record<string, unknown>): Access {
      const L = isObj(a.links) ? Object.entries(a.links) : null
      const good = ['basic', 'custom'].includes(String(a.level)) && LEVELS.includes(a.files) && LEVELS.includes(a.search) && LEVELS.includes(a.fetch)
        && L && L.length <= MOST && L.every(([k, x]) => k.length > 0 && k.length <= 200 && isObj(x) && LEVELS.includes(x.read) && LEVELS.includes(x.write))
      if (!good) throw new BadAccess('접근 수준을 읽을 수 없습니다')
      const next = read(a)
      saveJson(file, next)
      return next
    },
  }
}
export type AccessStore = ReturnType<typeof openAccess>

const opened = (x: { read: Level; write: Level } | undefined) => !!x && (x.read !== 'off' || x.write !== 'off')
/** 이 연결을 하나라도 쓸 수 있는가 */
export const linked = (a: Access, name: string): boolean => Object.hasOwn(a.links, name) && opened(a.links[name])

/** 비서의 도구가 아닌 것을 써도 되는가. 어느 연결의 것인지 모르면 막는다 */
export function levelFor(a: Access, tool: string, connections: string[]): Level {
  if (a.level !== 'custom') return 'off'
  if (['Read', 'Grep', 'Glob'].includes(tool)) return a.files === 'off' ? 'off' : 'ask' // 허용이면 claude가 묻지 않고 읽는다. 그래도 물어 온 것은 규칙 밖이다
  if (tool === 'WebSearch') return a.search
  if (tool === 'WebFetch') return a.fetch
  const [does, name] = foreignKind(tool, connections)?.split(/:(.*)/s) ?? []
  return name !== undefined && (does === 'read' || does === 'write') && Object.hasOwn(a.links, name) ? a.links[name]![does] : 'off'
}

/** 전에 볼 수 있던 것을 지금도 모두 볼 수 있는가. 아니면 그때 읽은 것이 남지 않게 대화를 새로 시작한다. 적어 둔 것이 없으면 무엇을 읽었는지 모른다 */
export function covers(now: Access, was: Access | undefined): boolean {
  if (!was) return false
  const on = (x: Level | boolean) => x !== 'off' && x !== false // 전에 적어 둔 대화에는 files가 참, 거짓으로 있다
  return (!on(was.files) || on(now.files)) && (!on(was.search) || on(now.search)) && (!on(was.fetch) || on(now.fetch))
    && Object.entries(was.links).every(([k, x]) => !opened(x) || linked(now, k) && (!on(x.read) || on(now.links[k]!.read)))
}

/** 지시문 끝에 더하는 말. AI가 할 수 없는 일을 된다고 하지 않게 한다 */
export function tellAccess(a: Access, tongue?: Tongue): string {
  const how = '비서를 켜 둔 컴퓨터의 대시보드에서 주인이 접근 수준을 바꾸면 된다고 알린다. 이 대화나 채팅으로는 바꿀 수 없다.'
  if (a.level !== 'custom') return ai(tongue, '\n\n## 접근 수준\n지금은 기본 수준이다. 세계의 도구만 쓸 수 있다. 이 컴퓨터의 파일과 명령, 웹 검색, Slack이나 메일 같은 연결은 쓸 수 없다. 그런 일을 부탁받으면 할 수 없다고 말하고, {0}', how)
  const can = [a.files !== 'off' && ai(tongue, '허락된 폴더의 파일'), a.search !== 'off' && ai(tongue, '웹 검색'), a.fetch !== 'off' && ai(tongue, '웹 페이지 읽기'), ...Object.keys(a.links).filter(k => linked(a, k))].filter(Boolean)
  return ai(tongue, '\n\n## 접근 수준\n지금은 맞춤 수준이다. 세계의 도구 말고 주인이 허락한 것: {0}. 허락하지 않은 것이 필요하면 할 수 없다고 말하고, {1}', can.join(', ') || ai(tongue, '없음'), how)
}
