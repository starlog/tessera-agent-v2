import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { example, type Model } from '../engines/example.ts'
import { openEngine } from '../engines/index.ts'
import { contract, type Scene } from './contract.ts'
import { connect } from './mcp-client.ts'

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

// MCP로 도구를 받는 에이전트도 같은 약속을 지킬 수 있는지 본다
contract('example(MCP)', scene => {
  const inner = example(fake[scene])
  return {
    ...inner,
    async run(job, on) {
      if (scene !== 'tool') return inner.run(job, on)
      const mcp = connect(job.tools.mcp())
      try {
        const list = await mcp.list()
        return await inner.run({ ...job, tools: { ...job.tools, list: () => list, call: mcp.call } }, on)
      } finally { mcp.close() }
    },
  }
})

test('엔진은 이용자가 골라야 한다. 고르지 않으면 무엇이 있는지 알린다', () => {
  const from = { example: { open: () => example() } }, home = { dir: '/없는 곳', options: {} }
  assert.equal(openEngine('example', home, from).name, 'example')
  assert.throws(() => openEngine(undefined, home, from), /고르지 않았습니다.*example/)
  assert.throws(() => openEngine('toString', home, from), /없는 엔진/)
})
