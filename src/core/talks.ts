// 대화마다 남기는 것: 엔진별 세션 번호, 맡았지만 끝내지 못한 말, 그리고 엔진을 바꿨을 때 알려 줄 앞의 이야기
import fs from 'node:fs'
import path from 'node:path'
import { ai, type Tongue } from '../aiwords.ts'
import type { Access } from '../policy/access.ts'
import { loadJson, saveJson } from '../store.ts'
import type { Lang } from '../words.ts'
import type { GameSession } from './gametalk.ts'

const TURNS = 30, LONG = 4000, LEFT = 20_000, NEWS = 12_000

export interface TalkRecord {
  /** 엔진의 이름 → 그 엔진의 세션 번호 */
  sessions: Record<string, string>
  /** 맡았지만 끝내지 못한 말 */
  left?: string
  /** 마지막으로 일을 시작한 때 */
  at: number
  n: number
  /** 마지막으로 일할 때의 접근 수준. 좁아지면 대화를 새로 시작한다 */
  access?: Access
  turns: { n: number; by: string; asked: string; answer: string }[]
  /** 엔진의 이름 → 그 엔진이 아는 마지막 이야기 */
  seen: Record<string, number>
  /** 주인이 마지막으로 쓴 화면 언어. 한국어이면 적지 않는다 */
  lang?: Lang
  /** 엔진의 이름 → 그 엔진의 세션이 아는 주인의 언어. 한국어이면 적지 않는다. '?'는 일이 도중에 끝나 전해졌는지 모르는 것이다 */
  langs?: Record<string, Lang | '?'>
  /** 엔진의 이름 → 그 엔진의 세션이 아는 지시(Prompts.mark). 기본값이면 적지 않는다 */
  told?: Record<string, string>
  /** 놀이의 차례만 맡는 세션(gametalk.ts) */
  game?: GameSession
  /** 그 세션이 둔 차례 가운데 본 대화가 아직 모르는 것 */
  played?: { n: number; said: string[] }
  /** AI가 지난 차례에 도구를 하나도 쓰지 않았다 */
  idle?: boolean
}

/** 이 대화가 쓰는 세션 모두. [엔진의 이름, 세션 번호] */
export const sessionsOf = (t: TalkRecord): [string, string][] => [...Object.entries(t.sessions), ...(t.game ? [[t.game.by, t.game.session] as [string, string]] : [])]

export function openTalks(dir: string) {
  const all = new Map<string, TalkRecord>()
  function file(talk: string): string {
    if (!/^[\w-]{1,64}$/.test(talk)) throw new Error('올바르지 않은 대화입니다')
    return path.join(dir, talk + '.json')
  }
  function get(talk: string): TalkRecord {
    let t = all.get(talk)
    if (!t) all.set(talk, t = { sessions: {}, at: 0, n: 0, turns: [], seen: {}, ...loadJson(file(talk)) } as TalkRecord)
    return t
  }
  return {
    get,
    save(talk: string): void { saveJson(file(talk), get(talk)) },
    leave(talk: string, text: string): void {
      const t = get(talk)
      t.left = [t.left, text].filter(Boolean).join('\n\n').slice(-LEFT)
    },
    done(talk: string, by: string, asked: string, answer: string): void {
      const t = get(talk)
      t.turns = [...t.turns, { n: ++t.n, by, asked: asked.slice(0, LONG), answer: answer.slice(0, LONG) }].slice(-TURNS)
      t.seen[by] = t.n
      delete t.left
    },
    /** 나눈 이야기와 세션을 잊는다. 끝내지 못한 말은 주인이 한 말이므로 남긴다. 잊은 세션을 [엔진, 번호]로 돌려준다 */
    renew(talk: string): [string, string][] {
      const t = get(talk), gone = sessionsOf(t)
      Object.assign(t, { sessions: {}, turns: [], seen: {} })
      delete t.langs
      delete t.told
      delete t.game
      delete t.played
      delete t.idle
      return gone
    },
    /** 다른 엔진이 나눈 이야기 가운데 이 엔진이 모르는 것 */
    missed(talk: string, by: string, tongue?: Tongue): string {
      const t = get(talk), L = t.turns.filter(x => x.by !== by && x.n > (t.seen[by] ?? 0))
      if (!L.length) return ''
      const s = L.map(x => ai(tongue, '주인: {0}\n비서: {1}', x.asked, x.answer)).join('\n\n')
      return ai(tongue, '(이 대화에서 다른 모델이 비서로서 나눈 말입니다. 이어서 답하세요.\n{0})\n\n', s.length > NEWS ? '…' + s.slice(-NEWS) : s)
    },
    drop(talk: string): void {
      all.delete(talk)
      fs.rmSync(file(talk), { force: true })
    },
  }
}
export type Talks = ReturnType<typeof openTalks>
