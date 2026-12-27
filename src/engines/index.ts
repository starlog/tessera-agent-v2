// 쓸 수 있는 엔진의 목록. 새 엔진은 여기에 한 줄로 더한다
import { claude } from './claude/index.ts'
import { local } from './local/index.ts'
import type { Engine, EngineHome } from './types.ts'

type Open = (home: EngineHome) => Engine

export const engines: Record<string, Open> = {
  claude,
  ollama: home => local('ollama', home),
  lmstudio: home => local('lmstudio', home),
}

/** 기본 엔진은 없다. 어떤 AI를 쓸지는 이용자가 정한다 */
export function openEngine(name: string | undefined, home: EngineHome, from: Record<string, Open> = engines): Engine {
  const names = Object.keys(from).join(', ') || '없음'
  if (!name) throw new Error(`쓸 엔진을 고르지 않았습니다. 고를 수 있는 것: ${names}`)
  if (!Object.hasOwn(from, name)) throw new Error(`${name}: 없는 엔진입니다. 고를 수 있는 것: ${names}`)
  return from[name]!(home)
}
