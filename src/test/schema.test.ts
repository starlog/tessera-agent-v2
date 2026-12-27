import assert from 'node:assert/strict'
import { test } from 'node:test'
import { any, arr, BadInput, num, obj, opt, pick, str, yes, type TypeOf } from '../schema.ts'

const S = obj({ name: str('이름', { max: 5 }), kind: pick(['a', 'b']), at: opt(arr(num('', { min: 0, max: 9 }), '', { max: 2 })), on: opt(yes()), spec: opt(any()) })

test('맞는 값은 그대로, 타입도 함께 얻는다', () => {
  const v: TypeOf<typeof S> = S.read({ name: '오두막', kind: 'a', at: [1, 2] })
  assert.deepEqual(v, { name: '오두막', kind: 'a', at: [1, 2] })
  const kind: 'a' | 'b' = v.kind // 타입 검사가 본다
  assert.equal(kind, 'a')
  assert.deepEqual(S.read({ name: '집', kind: 'b', at: null }), { name: '집', kind: 'b' }, '비운 칸은 없는 것으로 본다')
})

test('틀리면 어디가 왜 틀렸는지 알린다', () => {
  const ok = { name: '집', kind: 'a' }
  for (const [v, why] of [
    [null, /입력: 객체/], [{ kind: 'a' }, /name: 꼭/], [{ ...ok, name: '여섯글자이름' }, /name: 5자/], [{ ...ok, kind: 'c' }, /kind: a, b/],
    [{ ...ok, at: [1, 10] }, /at\[1\]: 9 이하/], [{ ...ok, at: [1, 2, 3] }, /at: 2개/], [{ ...ok, at: [NaN] }, /at\[0\]: 숫자/],
    [{ ...ok, on: 'true' }, /on: true/], [{ ...ok, spec: [] }, /spec: 객체/], [{ ...ok, nmae: 1 }, /nmae: 없는 칸.*name/], [{ ...ok, toString: 1 }, /toString: 없는 칸/],
  ] as const) assert.throws(() => S.read(v), e => e instanceof BadInput && why.test(e.message), JSON.stringify(v))
})

test('AI에게 줄 JSON Schema를 만든다', () => {
  assert.deepEqual(obj({ text: str('200자까지', { max: 200 }), run: opt(yes()) }).json, {
    type: 'object',
    properties: { text: { type: 'string', description: '200자까지', maxLength: 200 }, run: { type: 'boolean' } },
    required: ['text'],
  })
})
