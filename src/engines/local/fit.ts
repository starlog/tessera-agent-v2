// 대화를 모델의 문맥에 맞게 줄인다
import { ai, TONGUES, type Tongue } from '../../aiwords.ts'
import { words, type Block, type Message } from './speak.ts'

const IMAGE = 3000 // 그림 하나를 글자 수로 어림한 것
const GONE = '(오래되어 지운 결과)'
const CUT = '(앞의 대화는 길어서 지워졌습니다)'

export function sizeOf(v: unknown): number {
  if (typeof v === 'string') return v.length
  if (Array.isArray(v)) return v.reduce<number>((a, x) => a + sizeOf(x), 0)
  if (v && typeof v === 'object') return (v as { type?: unknown }).type === 'image' ? IMAGE : Object.values(v).reduce<number>((a, x) => a + sizeOf(x), 20)
  return 5
}
const isResult = (m: Message) => m.role === 'user' && m.content.some(b => b.type === 'tool_result')

/** 오래된 도구 결과부터 지우고, 그래도 크면 앞의 대화부터 지운다. 도구를 부른 것과 결과의 짝은 깨지 않는다. 받은 배열은 바꾸지 않는다 */
export function fit(messages: Message[], most: number, lang?: Tongue): Message[] {
  const cut = ai(lang, CUT), cuts = TONGUES.map(x => ai(x, CUT)) // 도중에 언어가 바뀌어도 두 번 적지 않는다
  let L = messages
  const change = (i: number, f: (b: Block) => Block) => { L = L.with(i, { ...L[i]!, content: L[i]!.content.map(f) }) }
  if (sizeOf(L) <= most) return L

  for (let i = 0; i < L.length - 4 && sizeOf(L) > most; i++) {
    if (isResult(L[i]!)) change(i, b => (b.type === 'tool_result' ? { ...b, content: ai(lang, GONE) } : b))
  }
  while (sizeOf(L) > most) {
    const at = L.findIndex((m, i) => i > 0 && m.role === 'user' && !isResult(m))
    if (at < 0) break
    L = L.slice(at)
    const first = L[0]!
    if (!first.content.some(b => b.type === 'text' && cuts.includes(b.text))) L = L.with(0, { ...first, content: [words(cut), ...first.content] })
  }
  for (let i = 0; i < L.length - 2 && sizeOf(L) > most; i++) { // 일 하나가 아주 길 때
    if (L[i]!.role === 'assistant') change(i, b => (b.type === 'tool_use' && sizeOf(b.input) > 500 ? { ...b, input: {} } : b))
  }
  return L
}
