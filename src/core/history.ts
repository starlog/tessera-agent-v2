// 끝난 일의 기록. 말의 내용은 적지 않는다
import { loadJson, saveJson } from '../store.ts'

export interface Done { at: number; talk: string; end: string; sec: number; tools: number; input: number; output: number; engine: string; model?: string; /** input 가운데 캐시에서 읽은 것 */ cached?: number; /** 놀이의 차례(gametalk.ts) */ game?: true; /** 반려동물에게 한 말(petdesk.ts) */ pet?: true; /** 자세의 요청(seatdesk.ts) */ seat?: true }
export interface Day { at: number; jobs: number; done: number; errors: number; sec: number; input: number; output: number; /** 읽은 토큰 가운데 캐시의 몫(0~1). 캐시를 알 수 있는 일만 센다. 없으면 적지 않는다 */ cached?: number }
const MOST = 10_000

/** 오늘까지 며칠의 합계. 일이 많아도 빠짐없이 센다 */
export function daysOf(list: readonly Done[], count = 7, now = new Date()): Day[] {
  const start = (back: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime()
  return Array.from({ length: count }, (_, i) => {
    const at = start(count - 1 - i), end = start(count - 2 - i), L = list.filter(x => x.at >= at && x.at < end)
    const sum = (k: 'sec' | 'input' | 'output') => L.reduce((n, x) => n + (x[k] || 0), 0)
    const known = L.filter(x => x.cached !== undefined), read = known.reduce((n, x) => n + x.input, 0)
    return { at, jobs: L.length, done: L.filter(x => x.end === 'done').length, errors: L.filter(x => x.end === 'error').length, sec: sum('sec'), input: sum('input'), output: sum('output'), ...(read > 0 && { cached: known.reduce((n, x) => n + x.cached!, 0) / read }) }
  })
}

export function openHistory(file: string) {
  const saved = loadJson(file)
  let list: Done[] = Array.isArray(saved) ? saved : []
  return {
    get list(): readonly Done[] { return list },
    add(x: Done): void {
      list = [...list, x].slice(-MOST)
      saveJson(file, list)
    },
  }
}
export type History = ReturnType<typeof openHistory>
