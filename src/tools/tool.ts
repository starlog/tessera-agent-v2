// 비서의 도구를 적는 법. 도구 하나는 파일 하나이고, AI에게 줄 설명, 입력 검사, 허락, 승인 화면, 하는 일을 모두 그 파일에 적는다
import type { Tongue } from '../aiwords.ts'
import type { Picture } from '../craft/craft.mjs'
import type { Content } from '../engines/types.ts'
import type { openFiles, Power } from '../files.ts'
import type { ReadRules } from '../policy/read-rules.ts'
import type { Named, Reply, TalkServer } from '../protocol/server.ts'
import type { Schema } from '../schema.ts'

/** 할 수 없는 일이다. AI에게 까닭과 고칠 것을 알린다 */
export class BadTool extends Error {}

export type Rule = 'allow' | 'ask' | 'deny'

export interface Seen { name: string; x: number; z: number; mine: boolean }
export interface RoomPlan { plan: string; at: number; /** 주인이 가진 틸 */ teal?: number; items: { n: number; name: string; price: number; from_inventory?: boolean; /** 인벤토리의 것의 번호 */ item?: string }[] }

/** 대화마다 기억하는 것. 대화를 지울 때까지 남는다 */
export interface Memory {
  images: Map<string, Picture>
  drawn: number
  /** 만들었지만 아직 서버에 올리지 않은 미리보기. 열쇠는 image_id다(picture.ts) */
  previews: Map<string, Uint8Array>
  /** object_read로 본 물건 */
  objects: Map<string, Seen>
  plan: RoomPlan | null
}
export const newMemory = (): Memory => ({ images: new Map(), drawn: 0, previews: new Map(), objects: new Map(), plan: null })

export interface ToolContext {
  server: TalkServer
  memory: Memory
  /** 비서가 일하는 폴더 */
  cwd: string
  files: ReturnType<typeof openFiles>
  /** settings.json의 Read 규칙 */
  reads(): ReadRules
  signal: AbortSignal
  log(...a: unknown[]): void
  /** 승인 화면의 글을 주인의 언어로 옮긴다. 한국어 원문이 열쇠이고, {0}은 값의 자리다. 번역은 src/words.ts에 적는다 */
  tr(key: string, ...values: unknown[]): string
  /** AI에게 줄 글의 언어. 설명과 오류는 본체가 옮기므로, 결과에 글을 적거나 언어마다 다른 자료를 고를 때만 쓴다 */
  tongue: Tongue
  /** 결과에 적을 글을 AI에게 줄 언어로 옮긴다. 영어 글은 src/prompts/en.ts에 적는다 */
  ai(key: string, ...values: unknown[]): string
  /** 채팅에서 비서 창으로 넘겼다 */
  handedOver(): void
}

interface Definition<I extends object, P> {
  name: string
  /** AI에게 줄 설명. 대화마다 읽히므로 한 줄로 짧게. 자세한 것은 help의 주제에 적는다 */
  about: string
  input: Schema<I>
  /** ask면 게임의 승인 단추로 묻는다. local인 도구는 대시보드에서 묻는다. settings.json이 바꿀 수 있다 */
  rule: 'allow' | 'ask'
  /** 승인 화면과 기록에 보일 이름 */
  title: string
  /** 일하는 동안 보일 말. 사람이 말하듯 적는다 */
  doing: string
  /** doing 앞에 만들 것의 이름(name 칸)을 붙인다 */
  named?: boolean
  reads?: boolean
  destroys?: boolean
  /** 세계의 채팅에서도 쓴다. 답을 남도 들으므로 주인만의 자료에 닿는 도구에는 적지 않는다 */
  chat?: 'too' | 'only'
  /** 놀이의 차례만 두는 세션에서도 쓴다. 차례마다 읽으므로 꼭 필요한 것에만 적는다 */
  game?: boolean
  /** 참가한 이용자의 게임에서 차례만 두는 세션에서도 쓴다. 그때 해도 되는 입력이면 true */
  usergame?(input: unknown): boolean
  /** 반려동물의 말을 듣는 세션(petdesk.ts)에서만 쓴다. 다른 곳에는 보이지 않는다 */
  pet?: true
  /** 자세의 요청을 듣는 세션(seatdesk.ts)에서만 쓴다 */
  seat?: true
  /** 주인이 폴더에 이것을 허락했을 때만 보인다 */
  needs?: Power
  /** 파일을 스스로 읽지 못하는 AI에게만 보인다 */
  bare?: boolean
  /** 이 컴퓨터의 파일을 읽는다. needs나 bare를 적은 도구는 적지 않아도 된다. 접근 수준에서 파일을 허락했을 때만 보이고, 미리 승인할 수 없다 */
  local?: true
  /** 이번 부름에만 rule보다 엄한 허락이 있으면 준다 */
  stricter?(ctx: ToolContext, input: I): Rule
  /** 승인을 묻기 전에 한다. 안 될 일이면 여기서 BadTool을 던져 주인에게 묻지 않는다. 돌려준 값은 승인 화면과 실행이 함께 쓰므로 본 것과 하는 일이 같다 */
  prepare?(input: I, ctx: ToolContext): P | Promise<P>
  /** 승인 화면에서 입력 앞에 붙일 말. 주인의 언어로 옮겨 보인다 */
  note?: string
  /** 승인 화면의 글을 통째로 정한다. 실제로 할 일이 모두 보여야 한다. 글은 ctx.tr로 옮긴다 */
  detail?(input: I, ctx: ToolContext, ready: P): string
  /** 미리 승인할 수 있는 일의 이름. 적지 않으면 rule이 ask일 때 도구의 이름이다. 서버의 PRE와 같아야 한다 */
  kind?(input: I): string
  /** 승인을 물을 때 서버에 함께 줄 것 */
  items?(input: I): unknown
  /** 승인 글에 적은 물건의 이름과 번호. 서버가 진짜 이름으로 바꿔 주인에게 보인다 */
  names?(input: I, ready: P): Named[]
  /** 적지 않으면 같은 이름의 일을 서버에 맡긴다. 그림도 보이려면 show()를 돌려준다 */
  run?(input: I, ctx: ToolContext, ready: P): unknown
  /** run을 적지 않았을 때 서버의 답을 기다릴 시간 */
  ms?: number
}

/** 입력을 검사하고 준비까지 마친 도구. 아직 하지는 않았다 */
export interface Ready {
  detail(): string
  kind?: string
  items?: unknown
  names?: Named[]
  /** 도구가 allow일 때 대신 쓸 더 엄한 허락 */
  rule?: Rule
  run(): Promise<Content[]>
}
export interface Tool {
  name: string
  about: string
  schema: Record<string, unknown>
  rule: 'allow' | 'ask'
  title: string
  doing: string
  named: boolean
  reads: boolean
  destroys: boolean
  chat?: 'too' | 'only'
  game?: boolean
  usergame?(input: unknown): boolean
  pet?: true
  seat?: true
  needs?: Power
  bare: boolean
  /** 세계 밖(이 컴퓨터의 파일)에 닿는다 */
  local: boolean
  open(input: unknown, ctx: ToolContext): Promise<Ready>
}

const text = (v: unknown): Content => ({ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v) ?? '' })
class Shown { content: Content[]; constructor(content: Content[]) { this.content = content } }

export interface Shot { bytes: Uint8Array | string; mimeType?: string }
/** 답과 그림을 함께 준다. bytes가 글이면 base64다 */
export const show = (answer: unknown, ...pictures: (Shot | undefined)[]) => new Shown([
  text(answer),
  ...pictures.flatMap((p): Content[] => (p ? [{ type: 'image', data: typeof p.bytes === 'string' ? p.bytes : Buffer.from(p.bytes).toString('base64'), mimeType: p.mimeType ?? 'image/png' }] : [])),
])

/** 승인 화면에 입력을 그대로 보인다 */
export const plainDetail = (note: string | undefined, input: unknown): string =>
  (note ? note + '\n\n' : '') + JSON.stringify(input, null, 2).replaceAll('\\n', '\n')

export function tool<I extends object, P = undefined>(d: Definition<I, P>): Tool {
  const local = d.local === true || d.bare === true || d.needs !== undefined
  return {
    name: d.name, about: d.about, schema: d.input.json, rule: d.rule, title: d.title, doing: d.doing,
    named: d.named ?? false, reads: d.reads ?? false, destroys: d.destroys ?? false, bare: d.bare ?? false, local,
    ...(d.chat && { chat: d.chat }), ...(d.game && { game: true }), ...(d.usergame && { usergame: d.usergame }), ...(d.pet && { pet: true as const }), ...(d.seat && { seat: true as const }), ...(d.needs && { needs: d.needs }),
    async open(raw, ctx) {
      const input = d.input.read(raw ?? {})
      if (d.named && !String((input as { name?: unknown }).name ?? '').trim()) throw new BadTool('name에 이름을 적으세요')
      const ready = await d.prepare?.(input, ctx) as P
      const kind = d.kind ? d.kind(input) : d.rule === 'ask' && !local ? d.name : undefined
      return {
        detail: () => (d.detail ? d.detail(input, ctx, ready) : plainDetail(d.note && ctx.tr(d.note), input)),
        ...(kind && { kind }),
        ...(d.items && { items: d.items(input) }),
        ...(d.names && { names: d.names(input, ready) }),
        ...(d.stricter && { rule: d.stricter(ctx, input) }),
        async run() {
          const out: Reply | unknown = d.run ? await d.run(input, ctx, ready) : await ctx.server.make(d.name, input, d.ms)
          return out instanceof Shown ? out.content : [text(out)]
        },
      }
    },
  }
}
