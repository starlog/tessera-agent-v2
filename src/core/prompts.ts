// 비서에게 주는 지시(시스템 프롬프트). 기본값은 src/prompts에 있고, 주인이 대시보드에서 고친 것은 이 컴퓨터에만 따로 둔다.
// 한국어와 영어 두 벌이고, 주인의 화면 언어가 한국어가 아니면 영어를 쓴다. 고친 것도 저마다 따로 둔다. 한쪽을 고치면 다른 쪽도 고친다.
// 허락을 묻는 규칙은 policy/가 지키므로 여기에 무엇을 적어도 바뀌지 않는다
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import type { Tongue } from '../aiwords.ts'
import { BadAccess } from '../policy/access.ts'
import { loadJson, saveJson } from '../store.ts'

/** work: 비서 창, chat: 세계의 채팅, game: 놀이의 차례(gametalk.ts), pet: 반려동물에게 한 말(petdesk.ts), seat: 자세의 요청(seatdesk.ts) */
export type PromptKind = 'work' | 'chat' | 'game' | 'pet' | 'seat'
/** 화면과 파일에 쓰는 이름. 한국어는 전과 같이 종류의 이름 그대로다 */
export type PromptName = PromptKind | `${PromptKind}.en`
export interface PromptView {
  text: string
  base: string
  /** 주인이 고친 것인가 */
  own: boolean
  /** 고친 뒤에 기본값이 새로 바뀌었는가 */
  old: boolean
}
const NAMES: PromptName[] = ['work', 'chat', 'game', 'pet', 'seat', 'work.en', 'chat.en', 'game.en', 'pet.en', 'seat.en'], MOST = 40_000
export const promptName = (k: PromptKind, tongue: Tongue): PromptName => (tongue === 'en' ? `${k}.en` : k)
const markOf = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

export function openPrompts(file: string) {
  const base = Object.fromEntries(NAMES.map(k => [k, fs.readFileSync(new URL(`../prompts/${k}.md`, import.meta.url), 'utf8')])) as Record<PromptName, string>
  /** 고친 것. 읽을 수 없으면 기본값을 쓴다 */
  function own(k: PromptName): { text: string; from: string } | null {
    const v = loadJson(file)?.[k]
    return typeof v?.text === 'string' && v.text.trim() ? { text: v.text, from: String(v.from) } : null
  }
  return {
    text: (k: PromptName): string => own(k)?.text ?? base[k],
    /** 어떤 지시인지 가리는 값. 기본값이면 빈 글이다 */
    mark: (k: PromptName): string => { const v = own(k); return v ? markOf(v.text) : '' },
    view: (): Record<PromptName, PromptView> => Object.fromEntries(NAMES.map(k => { const v = own(k); return [k, { text: v?.text ?? base[k], base: base[k], own: !!v, old: !!v && v.from !== markOf(base[k]) }] })) as Record<PromptName, PromptView>,
    /** 기본값과 같은 글을 저장하면 고친 것을 지운다. 그래야 새 판의 기본값을 따라간다 */
    save(name: unknown, given: unknown): PromptName {
      const k = NAMES.find(x => x === name)
      if (!k || typeof given !== 'string') throw new BadAccess('지시를 읽을 수 없습니다')
      const text = given.replace(/\r\n?/g, '\n')
      if (!text.trim()) throw new BadAccess('지시를 비워 둘 수 없습니다. 처음의 글로 돌리려면 기본값으로를 누르세요')
      if (text.length > MOST) throw new BadAccess(`지시는 ${MOST}자까지 적을 수 있습니다`)
      const { [k]: _, ...rest } = loadJson(file) ?? {}
      saveJson(file, text.trim() === base[k].trim() ? rest : { ...rest, [k]: { text, from: markOf(base[k]) } })
      return k
    },
  }
}
export type Prompts = ReturnType<typeof openPrompts>
