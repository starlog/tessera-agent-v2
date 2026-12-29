import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'room_plan',
  about: '가구와 값을 뽑기만 한다. help의 furnish',
  input: obj({ theme: str() }),
  rule: 'allow',
  title: '가구 고르기',
  doing: '어울리는 가구를 고르고 있어요',
  reads: true,
  async run(input, { server, memory }) {
    const r = await server.make('room_plan', input)
    if (typeof r.plan === 'string' && Array.isArray(r.items)) memory.plan = { plan: r.plan, items: r.items, at: Date.now(), ...(typeof r.owner_teal === 'number' && { teal: r.owner_teal }) } // 뽑지 못했으면 앞의 목록을 그대로 쓴다
    return r
  },
})
