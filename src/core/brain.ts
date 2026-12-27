// 어떤 AI를 쓸지 정하고 엔진을 켜 둔다. 대시보드에서 바꾸면 다음 일부터 새 엔진이 맡고, 하던 일은 앞의 엔진이 마친다
import type { Engine, EngineHome, EngineKind, ModelChoice } from '../engines/types.ts'
import { loadJson, saveJson } from '../store.ts'
import { say, type Lang } from '../words.ts'

/** 이용자가 고칠 수 있는 문제다. 글을 그대로 화면에 보인다 */
export class BadChoice extends Error {}
const bad = (why: string): never => { throw new BadChoice(why) }
type Options = Record<string, unknown>
const isObj = (v: unknown): v is Options => !!v && typeof v === 'object' && !Array.isArray(v)
const originOf = (v: unknown) => { try { return new URL(String(v)).origin } catch { return '' } }

export interface BrainOptions {
  kinds: Record<string, EngineKind>
  /** 대시보드에서 고른 것을 적는 파일. 있으면 first보다 앞선다 */
  file: string
  /** .env에서 고른 것 */
  first: { engine: string; options: Options }
  /** 엔진마다 쓸 폴더와 허락 규칙 */
  home(name: string): Omit<EngineHome, 'options'>
}

export function openBrain({ kinds, file, first, home }: BrainOptions) {
  const known = (name: unknown): name is string => typeof name === 'string' && Object.hasOwn(kinds, name)
  const saved = loadJson(file), opened = new Map<string, Engine>()
  let name = known(saved?.engine) ? saved.engine : known(first.engine) ? first.engine : ''
  let tell = () => {}
  const picked = new Promise<void>(ok => { tell = ok })
  if (name) tell()

  // 엔진은 이 값을 일할 때마다 읽는다. 켜 둔 엔진이 새 값을 보도록 같은 것을 계속 쓴다
  const options: Record<string, Options> = Object.fromEntries(Object.keys(kinds).map(k => [k, {
    ...(k === first.engine ? first.options : first.options.bin ? { bin: first.options.bin } : {}),
    ...(isObj(saved?.options?.[k]) ? saved.options[k] : {}),
  }]))
  const stored: Record<string, Options> = Object.fromEntries(Object.keys(kinds).flatMap(k => (isObj(saved?.options?.[k]) ? [[k, saved.options[k]]] : []))) // .env에서 온 값은 옮겨 적지 않는다
  const fieldsOf = (k: string) => kinds[k]!.fields ?? []

  /** 화면에서 온 값을 지금 값과 합친다. 모르는 칸은 버린다 */
  function merge(k: string, given: unknown): Options {
    const a = isObj(given) ? given : {}, now = options[k]!, next: Options = {}
    for (const f of fieldsOf(k)) {
      const v = a[f.key], or = now[f.key] ?? f.initial
      if (f.type === 'secret') continue
      if (v === undefined) next[f.key] = or
      else if (typeof v !== 'string' && typeof v !== 'number') bad(`${f.label}: 올바르지 않습니다`)
      else next[f.key] = String(v).trim() === '' ? f.initial : f.type === 'number' ? Number(v) : String(v).trim()
    }
    const moved = fieldsOf(k).some(f => f.type === 'url' && originOf(next[f.key]) !== originOf(now[f.key] ?? f.initial))
    for (const f of fieldsOf(k)) if (f.type === 'secret') {
      const v = a[f.key]
      next[f.key] = typeof v === 'string' && v.trim() ? v.trim() : v === null || moved ? '' : now[f.key] // 저장한 토큰을 새 주소로 보내지 않는다. null은 지우라는 뜻이다
    }
    return Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined))
  }
  /** 엔진이 던진 말은 이용자에게 보일 것이다 */
  async function ask<T>(f: () => T | Promise<T>): Promise<T> {
    try { return await f() } catch (e) { return bad(e instanceof Error ? e.message : String(e)) }
  }
  const pick = (k: unknown): string => (known(k) ? k : bad('없는 AI입니다'))

  function of(k: string): Engine | null {
    if (!known(k)) return null
    let e = opened.get(k)
    if (!e) opened.set(k, e = kinds[k]!.open({ ...home(k), options: options[k]! }))
    return e
  }
  const model = (): string => (name ? String(options[name]!.model ?? '') : '')

  return {
    /** 지금 쓰는 엔진. 아직 고르지 않았으면 null */
    get engine(): Engine | null { return name ? of(name) : null },
    of, model,
    picked,
    title: (): string => (name ? kinds[name]!.title ?? name : ''),
    badge: (): string => (name ? [kinds[name]!.badge ?? name, model().split('/').pop()].filter(Boolean).join(', ') : ''), // 모델을 만든 곳(google/ 등)은 뺀다
    /** 답한 뒤 켜 둘 시간. 게임에서 정하므로 적어 두지 않는다 */
    warm(minutes: number): void { for (const o of Object.values(options)) o.warm = minutes },

    /** 화면에 보일 것. 토큰은 있는지만 알린다. 엔진이 적은 글은 여기서 옮긴다 */
    view: (lang?: Lang) => ({
      engine: name, model: model(),
      kinds: Object.entries(kinds).map(([k, x]) => ({
        name: k, title: x.title ?? k, about: say(lang, x.about ?? ''), listed: !!x.models, buttons: (x.buttons ?? []).map(({ id, label, doing }) => ({ id, label: say(lang, label), doing: say(lang, doing) })),
        fields: fieldsOf(k).map(f => ({ ...f, label: say(lang, f.label), ...(f.type === 'secret' ? { saved: !!options[k]![f.key] } : { value: options[k]![f.key] ?? f.initial ?? '' }) })),
      })),
    }),
    async save(k: unknown, given: unknown): Promise<void> {
      const to = pick(k), next = merge(to, given), clean = await ask(() => kinds[to]!.tidy?.(next) ?? next)
      saveJson(file, { engine: to, options: { ...stored, [to]: clean } })
      stored[to] = clean
      for (const f of fieldsOf(to)) delete options[to]![f.key]
      Object.assign(options[to]!, clean)
      name = to
      tell()
    },
    models: async (k: unknown, given: unknown): Promise<ModelChoice[]> => { const to = pick(k); return ask(() => kinds[to]!.models?.({ ...merge(to, given), ...(options[to]!.bin !== undefined && { bin: options[to]!.bin }) }) ?? []) },
    async press(k: unknown, id: unknown, given: unknown): Promise<string> {
      const to = pick(k), b = kinds[to]!.buttons?.find(x => x.id === id) ?? bad('없는 단추입니다')
      return ask(() => b.run(merge(to, given)))
    },
    async close(): Promise<void> { await Promise.all([...opened.values()].map(e => e.close?.())) },
  }
}
export type Brain = ReturnType<typeof openBrain>
