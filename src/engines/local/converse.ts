// 일 하나를 끝까지 한다: 모델에게 말한다 → 부른 도구를 돌린다 → 결과를 주고 다시 말한다
import { ai, aiSay, type Tongue } from '../../aiwords.ts'
import { CLIPPED } from '../../words.ts'
import type { ToolResult } from '../types.ts'
import { fit, sizeOf } from './fit.ts'
import { newPush, spoken } from './manner.ts'
import { BadLocal, type Place } from './models.ts'
import type { Shelf } from './shelf.ts'
import { speakTo, stopped, words, type Answer, type Block, type Message, type ToolResultBlock, type ToolUse } from './speak.ts'

const STEPS = 80
const SAME = 3 // 같은 것을 이만큼 부르면 말리고, 두 배면 멈춘다
const RESULT = 30_000 // 도구의 결과 하나에서 모델에게 줄 글자 수
/** 살펴보기만 하는 도구. 이것만 하고 "할게요"로 끝내면 일을 하지 않은 것이다 */
const LOOKS = new Set(['tools_open', 'help', 'look', 'items', 'placed', 'world_news', 'discover', 'object_read', 'body_read', 'land_read', 'land_assets', 'script_log', 'photo_read', 'file_read', 'file_list'])

export interface Talk {
  to: Place & { blind?: boolean }
  system: string
  /** 이어 쓸 대화. 제자리에서 자란다. 언제 멈춰도 도구를 부른 것과 결과의 짝이 맞는다 */
  messages: Message[]
  text: string
  /** AI에게 줄 글의 언어 */
  lang?: Tongue
  shelf: Shelf
  signal: AbortSignal
  /** 일하는 중에 주인이 더한 말을 꺼낸다 */
  more?(): string[]
  onBlock?(b: { type: string; name?: string }): void
  onNote?(text: string): void
  onUsage?(u: Answer['usage']): void
  onSave?(): void
}

function add(L: Message[], content: Block[]): void {
  const last = L.at(-1)
  if (last?.role === 'user') last.content.push(...content)
  else L.push({ role: 'user', content: [...content] })
}

function resultBlock(id: string, r: ToolResult, blind: boolean | undefined, lang?: Tongue): ToolResultBlock {
  const content = r.content.map(c => {
    if (c.type === 'text') return words(c.text.length > RESULT ? c.text.slice(0, RESULT) + ai(lang, '\n(뒤는 잘렸습니다)') : c.text)
    if (blind) return words(ai(lang, '(이 모델은 그림을 볼 수 없어 미리보기를 뺐습니다)'))
    return { type: 'image' as const, source: { type: 'base64' as const, media_type: c.mimeType, data: c.data } }
  })
  return { type: 'tool_result', tool_use_id: id, content: content.length ? content : [words(ai(lang, '(빈 답)'))], ...(r.error && { is_error: true as const }) }
}

/** 답에서 도구를 부른 것을 꺼낸다. broken이면 입력을 읽을 수 없었다 */
function usesOf(r: Answer, step: number): { use: ToolUse; broken: boolean }[] {
  return r.blocks.filter(b => b.type === 'tool_use').map((b, i) => {
    let input: unknown = b.input ?? {}, broken = false
    if (b.json.trim()) try { input = JSON.parse(b.json) } catch { broken = true }
    if (!input || typeof input !== 'object' || Array.isArray(input)) broken = true
    return { use: { type: 'tool_use', id: b.id || `call_${step}_${i}`, name: String(b.name), input: broken ? {} : input as Record<string, unknown> }, broken }
  })
}

/** 도구가 멈춤 신호를 듣지 않아도 기다리지 않는다 */
function untilStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((ok, fail) => {
    const stop = () => fail(stopped())
    if (signal.aborted) stop()
    signal.addEventListener('abort', stop, { once: true })
    work.then(ok, fail).finally(() => signal.removeEventListener('abort', stop))
  })
}

/** 주인에게 할 답들을 준다. 끝내지 못하면 던진다 */
export async function converse(t: Talk): Promise<string[]> {
  const { to, system, messages, shelf, signal, lang } = t
  const out: string[] = [], room = Math.min(16_000, Math.floor(to.context / 3)) // room은 답에 남겨 둘 토큰
  let push = newPush(t.text, lang)
  let held: string | null = null // 되돌린 말. 주인에게는 처음 한 말만 보인다
  let last = '', same = 0
  let rate = 2, tight = 1 // rate는 토큰 하나의 글자 수. 답을 받을 때마다 고친다
  add(messages, [words(t.text)])

  /** 문맥에 맞춰 줄여 보낸다. 어림이 틀려 넘쳤으면 한 번 더 줄인다 */
  async function send(): Promise<{ answer: Answer; names: string[] }> {
    const tools = shelf.shown().map(x => ({ name: x.name, description: x.about, input_schema: x.schema }))
    const fixed = sizeOf(system) + sizeOf(tools)
    for (;;) {
      const L = fit(messages, Math.max(4000, (to.context - room) * .9 * rate * tight - fixed), lang)
      if (L !== messages) messages.splice(0, messages.length, ...L)
      try {
        const answer = await speakTo(to, { system, messages, tools, max_tokens: room }, { signal, onBlock: t.onBlock })
        t.onUsage?.(answer.usage)
        if (answer.usage.input > 500) rate = Math.min(4, Math.max(.8, (fixed + sizeOf(messages)) / answer.usage.input))
        return { answer, names: tools.map(x => x.name) }
      } catch (e) {
        if (signal.aborted || tight < 1 || !/too long|context|exceed/i.test((e as Error).message)) throw e
        tight = .5
      }
    }
  }

  async function call(use: ToolUse, broken: boolean, cut: boolean): Promise<ToolResultBlock> {
    const { name, input } = use, looks = LOOKS.has(name), key = name + JSON.stringify(input)
    same = key === last ? same + 1 : 1
    last = key
    const no = (text: string): ToolResult => ({ content: [words(aiSay(lang, text))], error: true })
    const tool = shelf.find(name), note = shelf.use(name, input)
    let r: ToolResult
    if (broken) r = no(cut ? '도구에 넘길 내용이 너무 길어 잘렸습니다. 작게 나누어 부르세요' : '도구에 넘긴 JSON이 올바르지 않습니다')
    else if (!tool) r = no('없는 도구입니다')
    else if (same > SAME) r = no('같은 일을 되풀이하고 있습니다. 다른 방법을 쓰거나 주인에게 알리세요')
    else try { r = await untilStopped(tool.call(input), signal) } catch (e) {
      if (signal.aborted) throw stopped()
      if (!looks) push.done() // 답 없이 끊기면 되었는지 모르므로 한 것으로 친다
      r = no((e as Error).message)
    }
    if (r.refused) push.done()
    else if (!looks) { if (r.error) push.failed(); else push.done() }
    return resultBlock(use.id, note && !r.error ? { ...r, content: [...r.content, words(note)] } : r, to.blind, lang)
  }

  for (let step = 0; step < STEPS; step++) {
    const { answer, names } = await send(), uses = usesOf(answer, step)
    const said = spoken(answer.blocks.filter(b => b.type === 'text').map(b => b.text).join('\n'))

    const again = uses.length ? null : push.next(said, names)
    if (again) {
      if (again.hold) held ??= said
      messages.push({ role: 'assistant', content: [words(said)] }, { role: 'user', content: [words(again.text)] })
      continue
    }
    if (held) { t.onNote?.(held); held = null }

    if (!uses.length) {
      messages.push({ role: 'assistant', content: [words(said || ai(lang, '(답 없음)'))] })
      t.onSave?.()
      if (said) out.push(said)
      if (answer.stop === 'max_tokens') out.push(CLIPPED)
      const extra = t.more?.() ?? []
      if (!extra.length) return out
      add(messages, extra.map(words))
      push = newPush(extra.at(-1)!, lang)
      continue
    }

    if (said) t.onNote?.(said)
    const results: Block[] = []
    for (const { use, broken } of uses) results.push(await call(use, broken, answer.stop === 'max_tokens'))
    if (same > SAME * 2) throw new BadLocal('모델이 같은 일을 되풀이해 멈췄습니다. 다른 모델을 써 보세요')
    messages.push({ role: 'assistant', content: [...(said ? [words(said)] : []), ...uses.map(u => u.use)] }, { role: 'user', content: results })
    t.onSave?.()
    const extra = t.more?.() ?? []
    if (extra.length) {
      push.told(extra.at(-1)!)
      add(messages, extra.map(s => words(ai(lang, '(일하는 중에 주인이 더한 말) {0}', s))))
    }
  }
  throw new BadLocal(`도구를 ${STEPS}번 넘게 써서 멈췄습니다`)
}
