// 끝난 일의 기록. 말의 내용은 적지 않는다
import { loadJson, saveJson } from '../store.ts'

export interface Done { at: number; talk: string; end: string; sec: number; tools: number; input: number; output: number; engine: string; model?: string; /** input 가운데 캐시에서 읽은 것 */ cached?: number; /** 놀이의 차례(gametalk.ts) */ game?: true }
export interface Day { at: number; jobs: number; done: number; errors: number; sec: number; input: number; output: number }
const MOST = 10_000

/** 오늘까지 며칠의 합계. 일이 많아도 빠짐없이 센다 */
export function daysOf(list: readonly Done[], count = 7, now = new Date()): Day[] {
  const start = (back: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime()
  return Array.from({ length: count }, (_, i) => {
    const at = start(count - 1 - i), end = start(count - 2 - i), L = list.filter(x => x.at >= at && x.at < end)
    const sum = (k: 'sec' | 'input' | 'output') => L.reduce((n, x) => n + (x[k] || 0), 0)
    return { at, jobs: L.length, done: L.filter(x => x.end === 'done').length, errors: L.filter(x => x.end === 'error').length, sec: sum('sec'), input: sum('input'), output: sum('output') }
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
