// 끝난 일의 기록. 말의 내용은 적지 않는다
import { loadJson, saveJson } from '../store.ts'

export interface Done { at: number; talk: string; end: string; sec: number; tools: number; input: number; output: number; engine: string; model?: string }
const KEEP = 8 * 24 * 60 * 60_000, MOST = 2000

export function openHistory(file: string) {
  const saved = loadJson(file)
  let list: Done[] = Array.isArray(saved) ? saved : []
  return {
    get list(): readonly Done[] { return list },
    add(x: Done): void {
      list = [...list.filter(o => o.at > Date.now() - KEEP), x].slice(-MOST)
      saveJson(file, list)
    },
  }
}
export type History = ReturnType<typeof openHistory>
