// 모든 엔진이 지킬 약속의 시험. 엔진마다 자기 AI를 흉내 내는 가짜를 만들어 contract()에 넘긴다
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openBridge, type Bridge } from '../core/bridge.ts'
import type { Engine, Events, Job, Toolbox, ToolResult } from '../engines/types.ts'

/** 가짜 AI가 할 일
 * - echo: 이 세션에서 받은 주인의 말을 모두 이어 답한다. 답하기 전에 50ms 넘게 쉰다
 * - tool: say 도구를 { text: '안녕' }으로 한 번 부르고, 결과의 글과 그림의 mimeType을 이어 답한다
 * - hang: 답하지 않는다
 * - fail: 오류를 낸다 */
export type Scene = 'echo' | 'tool' | 'hang' | 'fail'

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function toolbox(result: ToolResult, bridge: Bridge) {
  const calls: { name: string; input: unknown }[] = []
  const box: Omit<Toolbox, 'mcp'> = {
    list: () => [{ name: 'say', about: '소리 내어 말한다', schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }],
    async call(name, input) { calls.push({ name, input }); return result },
  }
  let link: ReturnType<Bridge['add']> | undefined
  const tools: Toolbox = { ...box, mcp() { return (link ??= bridge.add(box)).server } }
  return { tools, calls }
}

const quiet: Events = { step() {}, note() {}, usage() {}, async approve() { return { ok: false, why: '거절함' } } }
const jobOf = (bridge: Bridge, more: Partial<Job> = {}): Job => ({
  text: '첫째 말', system: '비서다', cwd: process.cwd(), mode: 'work',
  tools: toolbox({ content: [] }, bridge).tools, signal: new AbortController().signal, onMore() {}, ...more,
})

export function contract(name: string, open: (scene: Scene) => Engine | Promise<Engine>) {
  const check = (what: string, scene: Scene, f: (e: Engine, bridge: Bridge) => Promise<void>, needs?: keyof Engine['can']) =>
    test(`${name}: ${what}`, { timeout: 20_000 }, async t => {
      const engine = await open(scene), bridge = await openBridge()
      try {
        if (needs && !engine.can[needs]) return t.skip(`can.${needs}가 아니다`)
        await f(engine, bridge)
      } finally { await engine.close?.(); await bridge.close() }
    })

  check('쓸 수 있는지 알리고 답한다', 'echo', async (e, bridge) => {
    const c = await e.check()
    assert.ok(c.ok, c.why)
    const r = await e.run(jobOf(bridge), quiet)
    assert.equal(r.error, undefined)
    assert.match(r.text, /첫째 말/)
  })

  check('도구를 부르고 결과를 AI에게 준다', 'tool', async (e, bridge) => {
    const { tools, calls } = toolbox({ content: [{ type: 'text', text: '말했습니다' }] }, bridge)
    const r = await e.run(jobOf(bridge, { tools }), quiet)
    assert.deepEqual(calls, [{ name: 'say', input: { text: '안녕' } }])
    assert.match(r.text, /말했습니다/)
  })

  check('거절된 것도 AI에게 알리고 일을 마친다', 'tool', async (e, bridge) => {
    const { tools } = toolbox({ content: [{ type: 'text', text: '주인이 거절했습니다' }], error: true }, bridge)
    const r = await e.run(jobOf(bridge, { tools }), quiet)
    assert.equal(r.error, undefined)
    assert.match(r.text, /거절했습니다/)
  })

  check('멈추라고 하면 곧 끝낸다', 'hang', async (e, bridge) => {
    const halt = new AbortController(), from = Date.now()
    setTimeout(() => halt.abort(), 50)
    await e.run(jobOf(bridge, { signal: halt.signal }), quiet)
    assert.ok(Date.now() - from < 5000, '멈추는 데 5초가 넘게 걸렸다')
  })

  check('오류는 던지지 않고 알린다', 'fail', async (e, bridge) => {
    const r = await e.run(jobOf(bridge), quiet)
    assert.ok(r.error, 'Result.error가 비었다')
  })

  check('앞의 대화를 잇는다', 'echo', async (e, bridge) => {
    const { session } = await e.run(jobOf(bridge), quiet)
    assert.ok(session, 'Result.session이 비었다')
    const r = await e.run(jobOf(bridge, { text: '둘째 말', session }), quiet)
    assert.match(r.text, /첫째 말/)
    assert.match(r.text, /둘째 말/)
  }, 'resume')

  check('일하는 중에 온 말을 받는다', 'echo', async (e, bridge) => {
    const r = await e.run(jobOf(bridge, { onMore(take) { setTimeout(() => take('덧붙인 말'), 10) } }), quiet)
    assert.match(r.text, /덧붙인 말/)
  }, 'steer')

  check('도구가 준 그림을 AI에게 준다', 'tool', async (e, bridge) => {
    const { tools } = toolbox({ content: [{ type: 'image', data: PNG, mimeType: 'image/png' }] }, bridge)
    assert.match((await e.run(jobOf(bridge, { tools }), quiet)).text, /image\/png/)
  }, 'images')
}
