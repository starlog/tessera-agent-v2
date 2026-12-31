// 반려동물의 새 동작: 계산은 서버가 하므로 그대로 전하고, 그림은 AI가 보게 돌려준다
import test from 'node:test'
import assert from 'node:assert/strict'
import pet_motion from '../tools/pet_motion.ts'
import { HELP } from '../tools/crafthelp.mjs'

test('적은 것을 그대로 서버에 전하고, 그림이 있을 때만 함께 보인다', async () => {
  const sent: unknown[] = [], png = Buffer.from('그림').toString('base64')
  const ctx = { server: { make: async (what: string, a: unknown) => { sent.push([what, a]); return (a as { do: string }).do === 'make' ? { item: 'i1', seconds: 1.6, picture: png } : { pets: [] } } } } as never
  const call = async (input: unknown) => (await pet_motion.open(input, ctx)).run()
  const made = await call({ do: 'make', pet: 'cat', name: '인사', spec: { keys: [] } }), list = await call({ do: 'pets' })
  assert.deepEqual(sent, [['pet_motion', { do: 'make', pet: 'cat', name: '인사', spec: { keys: [] } }], ['pet_motion', { do: 'pets' }]])
  assert.match(JSON.stringify(made), /i1/); assert.ok(JSON.stringify(made).includes(png)); assert.doesNotMatch(JSON.stringify(list), /image/)
})

test('남에게 파는 일은 이 도구가 하지 않는다', () => { assert.deepEqual(Object.keys((pet_motion.schema as { properties: object }).properties), ['do', 'pet', 'name', 'spec', 'replace', 'preview', 'item', 'cue', 'word']); assert.match(HELP.pet!, /market/) })
