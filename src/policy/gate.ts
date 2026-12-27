// 승인 문. 비서의 도구는 어떤 엔진이 부르든 실행하기 직전에 여기를 지난다. 조금이라도 애매하면 거절한다
import type { Ask } from '../engines/types.ts'
import type { Question, TalkServer } from '../protocol/server.ts'
import { BadTool, plainDetail, type Ready, type Tool } from '../tools/tool.ts'
import { t, type Lang } from '../words.ts'
import { levelFor, type Access } from './access.ts'
import type { Approvals } from './approvals.ts'
import { foreignTitle, strays } from './foreign.ts'
import { redact } from './redact.ts'
import { ruleOf, type Permissions } from './rules.ts'

/** 누구에게 묻는가 */
export interface Asker {
  talk: string
  mode: 'work' | 'chat'
  server: Pick<TalkServer, 'ask'>
  signal: AbortSignal
  /** 주인의 화면 언어. 없으면 한국어 */
  lang?: Lang
}
export interface GateOptions {
  approvals: Approvals
  /** settings.json의 permissions. 부를 때마다 읽는다. 읽지 못하면 던지고, 그러면 거절한다 */
  permissions(): Permissions | undefined
  cwd: string
  /** 주인이 대시보드에서 정한 접근 수준. 부를 때마다 읽는다 */
  access(): Access
  /** 주인이 연결한 도구의 이름들 */
  connections(): string[]
}

const LONGEST = 3900 // 승인 화면에 다 보이는 길이
/** 비서의 도구를 MCP로 줄 때의 서버 이름. settings.json의 규칙도 이 이름으로 적는다 */
export const SERVER = 'studio'

export function openGate({ approvals, permissions, cwd, access, connections }: GateOptions) {
  /** 묻지 않고 하는 일에도 건다 */
  function clean(detail: string): void {
    // 가린 글을 보고 승인하면 실제로는 가리지 않은 것이 나간다. 본 것과 하는 일이 다르지 않게 묻지 않고 거절한다
    if (redact(detail) !== detail) throw new BadTool('토큰, 비밀 열쇠, 주민등록번호, 카드 번호로 보이는 값이 들어 있어 하지 않았습니다. 주인에게 묻지도 않았습니다. 그 값을 빼고 다시 하세요. 그 값이 꼭 있어야 하는 일이면 주인에게 직접 해 달라고 하되, 값은 되풀이해 적지 마세요')
  }
  /** 허락받지 못하면 BadTool을 던진다 */
  async function askOwner(q: Question, to: Asker): Promise<void> {
    if (to.mode === 'chat') throw new BadTool('채팅에서는 할 수 없는 일입니다. hand_over로 비서 창에 넘기세요')
    const { detail } = q
    clean(detail)
    if (detail.length > LONGEST) throw new BadTool('내용이 너무 길어 주인이 모두 보고 승인할 수 없습니다. 짧게 나누세요') // 잘린 것을 승인하게 하지 않는다
    if (to.signal.aborted) throw new BadTool('끝난 일입니다')
    let id: unknown
    try { ({ id } = await to.server.ask(q)) } catch (e) { throw new BadTool(`승인을 물을 수 없습니다: ${e instanceof Error ? e.message : e}`) }
    if (id === null && q.items !== undefined) return // 옮길 수 있는 것이 없어 묻지 않았다. 도구를 부르면 서버가 까닭을 알려 준다
    if (typeof id !== 'string' || !id) throw new BadTool('승인을 물을 수 없습니다: 서버의 답이 올바르지 않습니다')
    const a = await approvals.wait(id, to.talk, to.signal)
    if (a.ok !== true) throw new BadTool(`${a.why || '거절함'}. 주인이 허락하지 않았습니다. 다른 방법으로 돌아가지 마세요`)
  }

  return {
    /** 비서의 도구. 허락되지 않으면 BadTool을 던진다 */
    async pass(tool: Tool, ready: Ready, to: Asker): Promise<void> {
      let rule
      try { rule = ruleOf(permissions(), `mcp__${SERVER}__${tool.name}`) ?? tool.rule } catch { throw new BadTool('settings.json을 읽을 수 없어 하지 않았습니다. 주인에게 알리세요') }
      if (rule === 'allow') rule = ready.rule ?? 'allow'
      if (rule === 'allow') return
      if (rule === 'deny') throw new BadTool('막아 둔 도구입니다')
      await askOwner({ tool: t(to.lang, tool.title), detail: ready.detail(), ...(ready.kind && { kind: ready.kind }), ...(tool.local && { local: true }), ...(ready.items !== undefined && { items: ready.items }) }, to)
    },

    /** 에이전트에 내장되었거나 주인이 연결한 도구. 에이전트가 물어 온 것만 온다(Events.approve) */
    async foreign({ tool, input }: Ask, to: Asker): Promise<{ ok: boolean; why?: string }> {
      try {
        if (to.mode === 'chat') throw new BadTool('채팅에서는 할 수 없는 일입니다. hand_over로 비서 창에 넘기세요')
        const rule = ruleOf(permissions(), tool), values = input && typeof input === 'object' ? input as Record<string, unknown> : {}
        if (rule === 'deny') throw new BadTool('막아 둔 도구입니다')
        if (tool.startsWith(`mcp__${SERVER}__`)) throw new BadTool('비서의 도구는 바로 부르세요. 승인은 그때 묻습니다')
        if (strays(cwd, tool, values)) throw new BadTool('일하는 폴더 안의 파일만 볼 수 있습니다. 주인에게 필요한 파일을 그 폴더에 넣어 달라고 하세요')
        const level = levelFor(access(), tool, connections())
        if (level === 'off') throw new BadTool('주인이 허락하지 않은 도구입니다. 주인에게 묻지도 않았습니다. 필요하면 비서를 켜 둔 컴퓨터의 대시보드에서 접근 수준을 바꾸면 된다고 알리세요')
        const detail = tool === 'Bash' ? `${values.description ? `${values.description}\n` : ''}${values.command}` : plainDetail(undefined, input ?? {})
        if (level === 'allow') { clean(detail); return { ok: true } }
        await askOwner({ tool: t(to.lang, foreignTitle(tool)), detail, local: true }, to) // 미리 승인할 이름은 보내지 않는다. 묻지 않을지는 대시보드에서만 고른다
        return { ok: true }
      } catch (e) {
        return { ok: false, why: e instanceof BadTool ? e.message : '확인하지 못해 거절했습니다' }
      }
    },
  }
}
export type Gate = ReturnType<typeof openGate>
