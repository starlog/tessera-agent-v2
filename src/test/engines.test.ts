import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { example, type Model } from '../engines/example.ts'
import { openEngine } from '../engines/index.ts'
import { contract, type Scene } from './contract.ts'

const fake: Record<Scene, Model> = {
  async echo(messages) {
    await pause(60)
    return { text: messages.flatMap(m => (m.role === 'user' ? [m.text] : [])).join(' / ') }
  },
  async tool(messages) {
    const last = messages.at(-1)
    if (last?.role !== 'tool') return { text: '', tool: { name: 'say', input: { text: '안녕' } } }
    return { text: last.content.map(c => (c.type === 'text' ? c.text : c.mimeType)).join(' ') }
  },
  hang: () => new Promise(() => {}),
  async fail() { throw new Error('AI에 연결하지 못했습니다') },
}
contract('example', scene => example(fake[scene]))

test('엔진은 이용자가 골라야 한다. 고르지 않으면 무엇이 있는지 알린다', () => {
  const from = { example: () => example() }
  assert.equal(openEngine('example', from).name, 'example')
  assert.throws(() => openEngine(undefined, from), /고르지 않았습니다.*example/)
  assert.throws(() => openEngine('toString', from), /없는 엔진/)
})
