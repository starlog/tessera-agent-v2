// AI에게 가는 글의 언어. 주인의 화면 언어가 한국어이면 한국어로, 그 밖의 언어이면 영어로 준다. 답할 언어는 따로 알려 준다(tongue).
// 코드에는 한국어로 적고, AI에게 건네는 자리에서 옮긴다. 영어 글은 prompts/en.ts에 있다. 이용자에게 보이는 글은 words.ts의 say와 t가 옮긴다
import { EN } from './prompts/en.ts'
import type { Lang } from './words.ts'

export type Tongue = 'ko' | 'en'
export const TONGUES: readonly Tongue[] = ['ko', 'en']
export const tongueOf = (lang?: Lang): Tongue => (!lang || lang === 'ko' ? 'ko' : 'en')

const HANGUL = /[가-힣]/
const fill = (s: string, v: readonly unknown[], again: (x: string) => string) => s.replace(/\{(\d)(\*?)\}/g, (x, i, deep) => (Number(i) < v.length ? (deep ? again(String(v[Number(i)])) : String(v[Number(i)])) : x))

/** 원문과 값으로 글을 만든다. 원문이 표에 없으면 던지지 않고 한국어로 준다. 빠진 것은 test/english.test.ts가 찾는다 */
export function ai(tongue: Tongue | undefined, key: string, ...v: unknown[]): string {
  if (tongue === 'en' && !v.length && !Object.hasOwn(EN, key)) return aiSay(tongue, key) // 만드는 도구의 notes처럼 이미 값이 채워진 글
  return fill(tongue === 'en' && Object.hasOwn(EN, key) ? EN[key]! : key, v, x => aiSay(tongue, x))
}

// 값의 자리가 있는 원문. 글자가 많은 것부터 견주어 더 자세한 것을 고른다
const FORMS = Object.keys(EN).filter(k => /\{\d\}/.test(k)).sort((a, b) => b.length - a.length)
  .map(key => ({ key, order: [...key.matchAll(/\{(\d)\}/g)].map(m => Number(m[1])), re: new RegExp(`^${key.split(/\{\d\}/).map(s => s.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')).join('([^]*?)')}$`) }))

/** 이미 만들어진 한국어 글을 옮긴다. 도구의 설명과 오류가 AI에게 가기 직전에 지난다. 모르는 글(남이 쓴 글, 서버가 이미 옮긴 글)은 그대로 둔다 */
export function aiSay(tongue: Tongue | undefined, text: string): string {
  if (tongue !== 'en' || !HANGUL.test(text)) return text
  if (Object.hasOwn(EN, text)) return EN[text]!
  const pose = /^(\d+)번 자세의 ([^\s:]+): ([^]+)$/.exec(text)
  if (pose) return `${aiSay(tongue, `${pose[1]}번 자세`)}, ${aiSay(tongue, `${pose[2]}: ${pose[3]}`)}`
  const at = /^([^\s:]+): ([^]+)$/.exec(text) // 입력 검사의 오류(어디가: 왜). 까닭의 틀이 '어디가'까지 값으로 삼지 않게 먼저 나눈다
  if (at && !FORMS.some(f => f.key.includes(': ') && f.re.test(text))) { const why = aiSay(tongue, at[2]!); if (why !== at[2]) return `${at[1] === '입력' ? EN['입력'] : at[1]}: ${why}` }
  for (const { key, order, re } of FORMS) {
    const m = re.exec(text)
    if (!m) continue
    const v: string[] = []
    order.forEach((n, i) => { v[n] = m[i + 1]! })
    if (key === '{0}의 {1}' && (!/^[\w.[\]]+(의 [\w.[\]]+)*$/.test(v[1]!) || (HANGUL.test(v[0]!) ? HANGUL.test(aiSay(tongue, v[0]!)) : !/^[\w.[\]]+$/.test(v[0]!)))) continue // 거의 값뿐인 틀('0번 모양의 at'). 뒤가 항목의 이름이고 앞이 우리 글일 때만 쓴다. 서버가 영어로 옮긴 글에 '나의 노트' 같은 이름이 들어 있을 수 있다
    return ai(tongue, key, ...v)
  }
  return text
}

/** 도구가 받는 값의 JSON Schema에서 설명만 옮긴다 */
export function aiSchema(tongue: Tongue | undefined, schema: Record<string, unknown>): Record<string, unknown> {
  if (tongue !== 'en') return schema
  const walk = (v: unknown, named: boolean): unknown => Array.isArray(v) ? v.map(x => walk(x, false))
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, !named && k === 'description' && typeof x === 'string' ? aiSay(tongue, x) : walk(x, !named && k === 'properties')]))
      : v
  return walk(schema, false) as Record<string, unknown>
}

/** 가린 비밀 값의 자리에 적힌 말(policy/redact.ts) */
export const aiHidden = (tongue: Tongue | undefined, text: string): string => (tongue === 'en' ? text.replace(/\[(?:비밀 값 가림|카드 번호 가림 · 끝자리 \d+)\]/g, x => aiSay(tongue, x)) : text)

// ---------- 답할 언어 ----------
const SPOKEN: Record<Lang, string> = { ko: 'Korean', ja: 'Japanese', en: 'English', zh: 'Simplified Chinese', es: 'Spanish' }

/** 지시문 끝에 더할 말. 한국어이면 아무것도 더하지 않는다 */
export const tongue = (lang: Lang): string => (lang === 'ko' ? '' : `\n\n## Reply language\nThe owner's screen language is ${SPOKEN[lang]}. Write everything in ${SPOKEN[lang]}: replies, what you say while working, what you say out loud, the names, descriptions and notes of things you make, memories and reminders. ${lang === 'en' ? '' : `This holds even though these instructions and the tools are in English. The example sentences above only show the tone; say them in the same tone in ${SPOKEN[lang]}. `}If the owner speaks another language, reply in that language.\n`)
/** 이어 하는 대화에서 언어가 바뀌었을 때 주인의 말 앞에 붙일 말 */
export const changed = (lang: Lang): string => (lang === 'ko' ? '(알림: 주인의 화면 언어가 한국어로 바뀌었습니다. 이제부터 한국어로 답합니다. 주인이 다른 언어로 말하면 그 언어로 답합니다.)\n\n'
  : `(Notice: The owner's screen language changed to ${SPOKEN[lang]}. From now on, reply in ${SPOKEN[lang]}. If the owner speaks another language, reply in that language.)\n\n`)
