// Ollama와 LM Studio의 모델을 고르고, 불러오고, 살펴본다. 서버마다 다른 답을 한 모양으로 맞춘다
export type Kind = 'ollama' | 'lmstudio'

/** 주인이 고칠 수 있는 문제다. 글을 그대로 보인다 */
export class BadLocal extends Error {}
const bad = (why: string): never => { throw new BadLocal(why) }

export const LEAST_CONTEXT = 24_000 // 도구 설명과 지시가 1만 토큰쯤이다
const LOAD = 5 * 60_000
export const START_CONTEXT = 64_000
export const NAME = { ollama: 'Ollama', lmstudio: 'LM Studio' }
export const URLS = { ollama: 'http://localhost:11434', lmstudio: 'http://localhost:1235' }

export interface Place {
  kind: Kind
  /** /v1을 뗀 주소 */
  url: string
  model: string
  context: number
  key: string
}
export interface LocalModel {
  id: string
  name: string
  size: number
  /** 모델이 받을 수 있는 가장 큰 문맥 */
  max: number | null
  isLoaded: boolean
  /** 불러온 문맥의 크기. 모르거나 불러오지 않았으면 0 */
  loaded: number
  instances: string[]
  /** 알 수 없으면 null */
  tools: boolean | null
  vision: boolean | null
}

function cleanUrl(v: unknown): string {
  let u: URL
  try { u = new URL(String(v).trim()) } catch { return bad('주소가 올바르지 않습니다. 예: http://localhost:11434') }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) bad('주소는 http:// 나 https:// 로 시작해야 합니다')
  return (u.origin + u.pathname).replace(/\/+$/, '').replace(/\/v1$/, '') // /v1을 붙여 적어도, 빼고 적어도 된다
}

/** 이용자가 적은 값을 검사한다 */
export function placeOf(kind: Kind, o: Record<string, unknown>): Place {
  const model = String(o.model ?? '').trim(), context = Number(o.context ?? START_CONTEXT), key = String(o.key ?? '').trim()
  if (model.length > 200 || model.startsWith('-') || /[\s\x00-\x1f]/.test(model)) bad('모델 이름이 올바르지 않습니다')
  if (!Number.isInteger(context) || context < LEAST_CONTEXT || context > 2e6) bad(`문맥 크기는 ${LEAST_CONTEXT} 이상이어야 합니다`)
  if (/[\r\n]/.test(key) || key.length > 500) bad('토큰이 올바르지 않습니다')
  return { kind, url: cleanUrl(o.url ?? URLS[kind]), model, context, key }
}

async function ask(at: Place, path: string, body?: object, { ms = 5000, signal }: { ms?: number; signal?: AbortSignal } = {}): Promise<any> {
  let r: Response
  try {
    r = await fetch(at.url + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', // 토큰을 다른 주소로 넘기지 않는다
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(at.key && { Authorization: `Bearer ${at.key}` }) },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]),
    })
  } catch (e) {
    if (signal?.aborted) return bad('멈췄습니다')
    return bad((e as Error).name === 'TimeoutError' ? `${at.url}가 제때 답하지 않습니다` : `${at.url}에 닿지 않습니다. 서버가 켜져 있는지, 포트가 맞는지 확인하세요`)
  }
  if (r.status === 401 || r.status === 403) bad('서버가 토큰을 받아 주지 않습니다. API 토큰을 확인하세요')
  const o = await r.json().catch(() => null) as any
  if (!r.ok || !o) {
    const why = o?.error?.message || o?.error
    bad(`서버의 오류: ${typeof why === 'string' ? why.slice(0, 300) : `HTTP ${r.status}`}`)
  }
  return o
}
type AskOptions = Parameters<typeof ask>[3]

async function ollama(at: Place, opt?: AskOptions): Promise<LocalModel[]> {
  const [tags, ps] = await Promise.all([ask(at, '/api/tags', undefined, opt), ask(at, '/api/ps', undefined, opt)])
  const on = new Map<string, number>((ps.models ?? []).map((m: any) => [m.name, m.context_length || 0]))
  const all = await Promise.all((tags.models ?? []).map(async (m: any) => {
    let caps: string[] | undefined = m.capabilities, info: Record<string, unknown> = {}
    try {
      const s = await ask(at, '/api/show', { model: m.name }, opt)
      caps = s.capabilities ?? caps
      info = s.model_info ?? {}
    } catch { /* 목록만으로도 고를 수 있다 */ }
    const max = Object.entries(info).find(([k]) => k.endsWith('.context_length'))?.[1]
    const model: LocalModel = {
      id: m.name, name: m.name, size: m.size || 0, max: typeof max === 'number' ? max : null,
      isLoaded: on.has(m.name), loaded: on.get(m.name) ?? 0, instances: [],
      tools: caps ? caps.includes('tools') : null, vision: caps ? caps.includes('vision') : null,
    }
    return { model, chat: !caps || caps.includes('completion') }
  }))
  return all.filter(m => m.chat).map(m => m.model)
}

async function lmstudio(at: Place, opt?: AskOptions): Promise<LocalModel[]> {
  const { models } = await ask(at, '/api/v1/models', undefined, opt)
  if (!Array.isArray(models)) bad('LM Studio의 답이 아닙니다. 주소를 확인하세요')
  return models.filter((m: any) => m.type === 'llm').map((m: any) => {
    const on: any[] = m.loaded_instances ?? []
    return {
      id: m.key, name: m.display_name || m.key, size: m.size_bytes || 0, max: m.max_context_length || null,
      isLoaded: on.length > 0, loaded: Math.max(0, ...on.map(i => i.config?.context_length || 0)), instances: on.map(i => i.id),
      tools: m.capabilities?.trained_for_tool_use ?? null, vision: m.capabilities?.vision ?? null,
    }
  })
}

export const listModels = (at: Place, opt?: AskOptions): Promise<LocalModel[]> => (at.kind === 'ollama' ? ollama : lmstudio)(at, opt)

async function find(at: Place, opt?: AskOptions): Promise<LocalModel> {
  if (!at.model) bad(`${NAME[at.kind]}에서 쓸 모델을 고르세요`)
  return (await listModels(at, opt)).find(m => m.id === at.model) ?? bad(`${NAME[at.kind]}에 ${at.model} 모델이 없습니다. 다시 고르세요`)
}

const roomOf = (at: Place, m: LocalModel): number => {
  const context = Math.min(at.context, m.loaded || at.context)
  if (context < LEAST_CONTEXT) bad(`${at.model}의 문맥이 ${context}으로 불러와져 모자랍니다. ${LEAST_CONTEXT} 이상으로 다시 불러오세요`)
  return context
}

/** 불러오지는 않고 쓸 수 있는지만 본다 */
export async function look(at: Place): Promise<void> {
  const m = await find(at)
  if (m.isLoaded) roomOf(at, m)
}

export interface Model extends Place { blind: boolean }

/** 일을 시작하기 전에 부른다. 모델을 불러오고, 쓸 수 있는 문맥의 크기를 정한다 */
export async function prepare(at: Place, signal?: AbortSignal): Promise<Model> {
  let m = await find(at, { signal })
  if (!m.isLoaded) {
    if (at.kind === 'ollama') await ask(at, '/api/generate', { model: at.model, stream: false }, { ms: LOAD, signal })
    else await ask(at, '/api/v1/models/load', { model: at.model, context_length: Math.min(at.context, m.max ?? at.context) }, { ms: LOAD, signal })
    m = await find(at, { signal })
  }
  return { ...at, context: roomOf(at, m), blind: m.vision === false }
}

/** LM Studio에 정한 문맥으로 다시 불러오게 한다. 다른 프로그램이 쓰던 것도 내려가므로 주인이 누를 때만 한다 */
export async function reload(at: Place): Promise<void> {
  if (at.kind !== 'lmstudio') bad('Ollama의 문맥은 Ollama 앱의 설정이나 OLLAMA_CONTEXT_LENGTH로 정합니다')
  const m = await find(at)
  if (m.max && at.context > m.max) bad(`이 모델의 문맥은 ${m.max}까지입니다`)
  for (const id of m.instances) await ask(at, '/api/v1/models/unload', { instance_id: id }, { ms: 60_000 })
  await ask(at, '/api/v1/models/load', { model: at.model, context_length: at.context }, { ms: LOAD })
}

/** 짧은 말과 도구 하나를 보내 답과 도구 쓰기가 되는지 본다 */
export async function tryOut(at: Place): Promise<{ ms: number; tools: boolean }> {
  if (!at.model) bad('모델을 고르세요')
  const from = Date.now()
  const r = await ask(at, '/v1/messages', {
    model: at.model, max_tokens: 2000,
    messages: [{ role: 'user', content: 'Call the ping tool now with word set to "ok".' }],
    tools: [{ name: 'ping', description: 'Connection test', input_schema: { type: 'object', properties: { word: { type: 'string' } }, required: ['word'] } }],
  }, { ms: LOAD })
  return { ms: Date.now() - from, tools: (r.content ?? []).some((b: any) => b.type === 'tool_use' && b.name === 'ping') }
}
