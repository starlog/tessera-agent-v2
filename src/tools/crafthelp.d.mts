// crafthelp.mjs의 타입. 도움말의 글은 v1과 같다. lang은 AI에게 줄 글의 언어다. 적지 않으면 한국어
type Tongue = 'ko' | 'en'
export const HELP: Record<string, string>
/** 서버의 목록을 읽어 붙일 주제 */
export const LISTS: string[]
export const BODY_PARTS: string[]
export const SCRIPT_TOPICS: string[]
/** 처음에는 감춰 두었다가 필요할 때 여는 도구의 묶음(로컬 모델) */
export const GROUPS: Record<string, { about: string; tools: string[]; topics: string[]; note?: string }>
export function bodyPart(info: Record<string, unknown>, part?: string, lang?: Tongue): Record<string, unknown> | null
export function scriptPart(info: Record<string, unknown>, topic: string, lang?: Tongue): Record<string, unknown>
export function helpOf(lang?: Tongue): Record<string, string>
export function groupsOf(lang?: Tongue): typeof GROUPS
