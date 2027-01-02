// 대화 하나의 도구 상자. 엔진에는 Toolbox로, MCP를 쓰는 에이전트에는 bridge를 거쳐 준다.
// 대화가 이어지는 동안 하나를 계속 쓴다. 켜 둔 에이전트가 다음 일에도 같은 MCP 서버를 쓰기 때문이다. 일을 하지 않는 동안에 온 부름은 거절한다
import { ai, aiSay, aiSchema, tongueOf } from '../aiwords.ts'
import { BadCraft } from '../craft/craft.mjs'
import type { McpServer, Toolbox, ToolInfo, ToolResult } from '../engines/types.ts'
import { BadFile, type openFiles, type Powers } from '../files.ts'
import type { Access } from '../policy/access.ts'
import type { Asker, Gate } from '../policy/gate.ts'
import type { ReadRules } from '../policy/read-rules.ts'
import { redact } from '../policy/redact.ts'
import { ServerError, type TalkServer } from '../protocol/server.ts'
import { BadInput } from '../schema.ts'
import { tools as all } from '../tools/index.ts'
import { BadTool, newMemory, type Tool, type ToolContext } from '../tools/tool.ts'
import { t, type Lang } from '../words.ts'
import type { Bridge } from './bridge.ts'

export interface ToolJob {
  /** game: 눌러 쓰는 물건에서 차례만 둔다. usergame: 참가한 이용자의 게임에서 차례만 둔다. pet: 반려동물에게 한 말만 듣는다 */
  mode: 'work' | 'chat' | 'game' | 'usergame' | 'pet' | 'seat'
  signal: AbortSignal
  /** 모델이 그림을 볼 수 있는가 */
  images: boolean
  /** Engine.can.files. 허락한 폴더에 쓰고 실행하는 도구를 준다. 아니면 일하는 폴더를 읽는 도구를 준다 */
  files: boolean
  /** 주인의 화면 언어. 일하는 중에 바뀔 수 있어 부를 때마다 묻는다. 없으면 한국어 */
  lang?(): Lang
  onCall?(tool: Tool, input: unknown): void
  /** 대시보드에서 주인의 답을 기다리기 시작하고 끝낼 때 부른다 */
  onWait?(on: boolean): void
}
export interface ToolboxOptions {
  talk: string
  server: TalkServer
  gate: Gate
  bridge: Bridge
  files: ReturnType<typeof openFiles>
  powers: Powers
  /** 주인이 대시보드에서 정한 접근 수준. 부를 때마다 읽는다 */
  access(): Access
  /** settings.json의 Read 규칙. 읽지 못하면 던진다 */
  reads(): ReadRules
  cwd: string
  log(...a: unknown[]): void
  /** 도구를 부르기 전에 기다릴 것. 일을 시작했다는 신호가 서버에 먼저 닿게 한다 */
  before?(): Promise<unknown>
  tools?: Tool[]
}

const fail = (text: string, refused = false): ToolResult => ({ content: [{ type: 'text', text }], error: true, ...(refused && { refused }) })
const told = (e: unknown): e is Error => [BadTool, BadInput, BadCraft, BadFile, ServerError].some(X => e instanceof X)

/** 글과 숫자를 하나씩 본다. JSON으로 이어 붙이면 줄바꿈이 \\n으로 바뀌어 바로 뒤의 비밀 값을 놓친다 */
const secretIn = (v: unknown): boolean =>
  typeof v === 'string' || typeof v === 'number' ? redact(v) !== String(v) : !!v && typeof v === 'object' && Object.entries(v).some(([k, x]) => secretIn(k) || secretIn(x))

/** 도구가 서버로 보내는 글을 모두 여기서 본다. 묻지 않고 하는 일에도 건다. 올리는 파일의 내용은 보지 않는다 */
export function careful(server: TalkServer): TalkServer {
  const check = (...sent: unknown[]) => { if (secretIn(sent)) throw new BadTool('토큰, 비밀 열쇠, 주민등록번호, 카드 번호로 보이는 값이 들어 있어 서버로 보내지 않았습니다. 그 값을 빼고 다시 하세요. 값은 되풀이해 적지 마세요') }
  return {
    async make(does, args, ms) { check(args); return server.make(does, args, ms) },
    async upload(kind, bytes, name, more) { check(name, more); return server.upload(kind, bytes, name, more) },
    asset: file => server.asset(file),
    ask: q => server.ask(q), // 승인 문이 먼저 본다
  }
}

export function openToolbox(o: ToolboxOptions) {
  const memory = newMemory(), server = careful(o.server), tools = o.tools ?? all
  let job: ToolJob | null = null, handed = false, link: ReturnType<Bridge['add']> | null = null
  /** AI에게 줄 글의 언어 */
  const tongue = (now = job) => tongueOf(now?.lang?.())

  function shown(): Tool[] {
    if (!job) return []
    const { mode, files } = job
    if (mode === 'pet') return tools.filter(t => t.pet)
    if (mode === 'seat') return tools.filter(t => t.seat)
    if (mode === 'game') return tools.filter(t => t.game)
    if (mode === 'usergame') return tools.filter(t => t.usergame)
    if (mode === 'chat') return tools.filter(t => t.chat)
    const local = o.access().files !== 'off'
    const can = new Set(files ? o.powers().folders.flatMap(f => f.can) : [])
    return tools.filter(t => t.chat !== 'only' && !t.pet && !t.seat && (!t.local || local) && (!t.bare || !files) && (!t.needs || can.has(t.needs)))
  }

  async function call(name: string, input: unknown, gone?: AbortSignal): Promise<ToolResult> {
    const now = job, say = (text: string, refused?: boolean) => fail(aiSay(tongue(now), text), refused)
    if (!now || now.signal.aborted) return say('끝난 일입니다')
    const signal = gone ? AbortSignal.any([now.signal, gone]) : now.signal
    const live = () => { if (job !== now || signal.aborted) throw new BadTool('끝난 일입니다') }
    try {
      const tool = shown().find(t => t.name === name)
      if (!tool) return say(tools.some(t => t.name === name) ? '여기서는 쓸 수 없는 도구입니다' : `${name.slice(0, 40)}: 없는 도구입니다`)
      if (now.mode === 'usergame' && !tool.usergame?.(input)) return say('지금은 game: "usergame"의 state, press, go만 할 수 있습니다')
      now.onCall?.(tool, input)
      await o.before?.()
      const lang = now.lang?.() ?? 'ko'
      const ctx: ToolContext = { server, memory, cwd: o.cwd, files: o.files, reads: o.reads, signal, log: o.log, tr: (key, ...v) => t(lang, key, ...v), tongue: tongueOf(lang), ai: (key, ...v) => ai(tongueOf(lang), key, ...v), handedOver: () => { handed = true } }
      const to: Asker = { talk: o.talk, mode: now.mode === 'chat' || now.mode === 'pet' || now.mode === 'seat' ? 'chat' : 'work', server: o.server, signal, lang, onWait: now.onWait }
      const ready = await tool.open(input, ctx)
      try { await o.gate.pass(tool, ready, to) } catch (e) {
        if (e instanceof BadTool) return say(e.message, true)
        throw e
      }
      live() // 승인을 기다리는 사이에 끝났으면 하지 않는다
      const content = await ready.run()
      return { content: now.images ? content : content.map(c => (c.type === 'image' ? { type: 'text', text: ctx.ai('(이 모델은 그림을 볼 수 없어 미리보기를 뺐습니다)') } : c)) }
    } catch (e) {
      if (told(e)) return say(e.message)
      o.log('도구 오류:', name, e)
      return say(`하지 못했습니다: ${e instanceof Error ? e.message : e}`)
    }
  }

  const list = (): ToolInfo[] => shown().map(t => ({ name: t.name, about: aiSay(tongue(), t.about), schema: aiSchema(tongue(), t.schema), reads: t.reads, destroys: t.destroys, doing: t.doing }))
  const box: Toolbox = {
    list,
    call: (name, input) => call(name, input),
    mcp(): McpServer { link ??= o.bridge.add({ list, call }); return tongue() === 'en' ? { ...link.server, env: { ...link.server.env, TESSERA_TOOLS_LANG: 'en' } } : link.server },
  }
  return {
    tools: box,
    begin(next: ToolJob): void { job = next; handed = false },
    /** 끝난 일에서 비서 창으로 넘겼는지 알려 준다 */
    end(): { handed: boolean } { job = null; return { handed } },
    /** 대화를 지울 때 부른다 */
    close(): void { job = null; link?.close(); link = null },
  }
}
