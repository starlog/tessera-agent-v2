// 도구의 입력을 적는 작은 도우미. 정의 하나에서 AI에게 줄 JSON Schema, 입력 검사, TypeScript 타입을 함께 얻는다.
// 이 프로그램에 필요한 것만 둔다. 범용 검증 라이브러리로 키우지 않는다

/** 입력이 틀렸다. AI가 읽고 고칠 수 있게 어디가 왜 틀렸는지 적는다 */
export class BadInput extends Error {}

export interface Schema<T> {
  json: Record<string, unknown>
  /** 맞으면 값을 돌려주고, 틀리면 BadInput을 던진다. at은 오류에 보일 자리다 */
  read(value: unknown, at?: string): T
}
export interface Optional<T> extends Schema<T | undefined> { optional: true }

export type TypeOf<S> = S extends Schema<infer T> ? T : never
type Shape = Record<string, Schema<unknown>>
type OptionalKeys<S extends Shape> = { [K in keyof S]: S[K] extends { optional: true } ? K : never }[keyof S]
type Read<S extends Shape> =
  & { [K in Exclude<keyof S, OptionalKeys<S>>]: TypeOf<S[K]> }
  & { [K in OptionalKeys<S>]?: TypeOf<S[K]> }

const bad = (at: string, why: string): never => { throw new BadInput(`${at || '입력'}: ${why}`) }
const about = (text?: string) => (text ? { description: text } : {})
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export const str = (text?: string, { max }: { max?: number } = {}): Schema<string> => ({
  json: { type: 'string', ...about(text), ...(max !== undefined && { maxLength: max }) },
  read(v, at = '') {
    if (typeof v !== 'string') return bad(at, '글이어야 합니다')
    if (max !== undefined && [...v].length > max) return bad(at, `${max}자까지입니다`)
    return v
  },
})

export const num = (text?: string, { min, max }: { min?: number; max?: number } = {}): Schema<number> => ({
  json: { type: 'number', ...about(text), ...(min !== undefined && { minimum: min }), ...(max !== undefined && { maximum: max }) },
  read(v, at = '') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return bad(at, '숫자여야 합니다')
    if (min !== undefined && v < min) return bad(at, `${min} 이상이어야 합니다`)
    if (max !== undefined && v > max) return bad(at, `${max} 이하여야 합니다`)
    return v
  },
})

export const yes = (text?: string): Schema<boolean> => ({
  json: { type: 'boolean', ...about(text) },
  read: (v, at = '') => (typeof v === 'boolean' ? v : bad(at, 'true나 false여야 합니다')),
})

/** 정해진 이름 가운데 하나 */
export const pick = <const V extends string>(values: readonly V[], text?: string): Schema<V> => ({
  json: { type: 'string', enum: [...values], ...about(text) },
  read: (v, at = '') => values.find(x => x === v) ?? bad(at, `${values.join(', ')} 가운데 하나여야 합니다`),
})

/** 이름이 아주 많을 때의 pick. 검사는 똑같이 하고, 목록은 따옴표 없는 한 줄로 적어 도구 목록을 짧게 한다 */
export const word = <const V extends string>(values: readonly V[]): Schema<V> => ({ ...pick(values), json: { type: 'string', description: values.join(' ') } })

/** 속을 여기서 검사하지 않는 객체. 만드는 쪽이나 서버가 따로 검사하는 것에만 쓴다 */
export const any = (text?: string): Schema<Record<string, unknown>> => ({
  json: { type: 'object', ...about(text) },
  read: (v, at = '') => (isObject(v) ? v : bad(at, '객체여야 합니다')),
})

export const arr = <T>(item: Schema<T>, text?: string, { max }: { max?: number } = {}): Schema<T[]> => ({
  json: { type: 'array', items: item.json, ...about(text), ...(max !== undefined && { maxItems: max }) },
  read(v, at = '') {
    if (!Array.isArray(v)) return bad(at, '목록이어야 합니다')
    if (max !== undefined && v.length > max) return bad(at, `${max}개까지입니다`)
    return v.map((x, i) => item.read(x, `${at}[${i}]`))
  },
})

/** 아무 값이나. 받는 쪽이 검사하는 것에만 쓴다 */
export const free = (text?: string): Schema<unknown> => ({ json: about(text), read: v => v })

/** 없어도 되는 칸. AI가 비운다는 뜻으로 null을 적기도 하므로 없는 것으로 본다 */
export const opt = <T>(inner: Schema<T>): Optional<T> => ({
  json: inner.json,
  optional: true,
  read: (v, at) => (v === undefined || v === null ? undefined : inner.read(v, at)),
})

export const obj = <S extends Shape>(shape: S, text?: string): Schema<Read<S>> => {
  const keys = Object.keys(shape), required = keys.filter(k => !('optional' in shape[k]!))
  return {
    json: {
      type: 'object',
      properties: Object.fromEntries(keys.map(k => [k, shape[k]!.json])),
      ...(required.length && { required }), // additionalProperties는 적지 않는다. 도구 목록은 대화마다 읽히고, 모르는 칸은 read가 거절한다
      ...about(text),
    },
    read(v, at = '') {
      if (!isObject(v)) return bad(at, '객체여야 합니다')
      const where = (k: string) => (at ? `${at}.${k}` : k)
      // 모르는 칸을 조용히 버리면 AI가 잘못 적은 것을 알 수 없다
      for (const k of Object.keys(v)) if (!Object.hasOwn(shape, k)) return bad(where(k), `없는 칸입니다. 쓸 수 있는 칸: ${keys.join(', ') || '없음'}`)
      const out: Record<string, unknown> = {}
      for (const k of keys) {
        const has = Object.hasOwn(v, k) && v[k] !== undefined
        if (!has && required.includes(k)) return bad(where(k), '꼭 있어야 합니다')
        const x = has ? shape[k]!.read(v[k], where(k)) : undefined
        if (x !== undefined) out[k] = x
      }
      return out as Read<S>
    },
  }
}
