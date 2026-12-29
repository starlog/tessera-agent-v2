import { arr, num, obj, opt, str, yes } from '../schema.ts'
import { undoable } from './choices.ts'
import { titled } from './seen.ts'
import { BadTool, tool } from './tool.ts'

const KEEP = 10 * 60_000 // 서버가 목록을 두는 시간(server/features/furnish.js의 pace.keep)

export default tool({
  name: 'room_furnish',
  about: 'room_plan의 가구를 산다. 틸이 든다',
  input: obj({ plan: opt(str()), skip: opt(arr(num(), '뺄 가구의 n')), undo: opt(yes('거둔다. 산 값은 안 돌아온다')) }),
  rule: 'ask',
  title: '집 꾸미기',
  doing: '집을 꾸미려는 참이에요',
  // 승인 화면에 보일 것과 실제로 살 것을 같은 목록에서 정한다. AI가 적은 값은 쓰지 않는다
  async prepare({ plan, skip = [], undo }, { memory, server }) {
    if (undo) { if (plan !== undefined || skip.length) throw new BadTool('undo는 혼자 적습니다. 거둔 뒤에 room_plan부터 다시 하세요'); await undoable(server, 'furnish'); return null }
    const p = memory.plan
    if (!p || p.plan !== plan) throw new BadTool('그런 plan이 없습니다. room_plan을 먼저 부르세요')
    if (Date.now() - p.at > KEEP) throw new BadTool('10분이 지난 plan입니다. room_plan을 다시 부르세요')
    if (!skip.every(n => p.items.some(x => x.n === n))) throw new BadTool('skip에는 room_plan의 n을 적습니다')
    const items = p.items.filter(x => !skip.includes(x.n))
    if (!items.length) throw new BadTool('놓을 가구가 없습니다')
    const total = items.reduce((sum, x) => sum + x.price, 0)
    if (p.teal !== undefined && total > p.teal) throw new BadTool(`주인의 틸이 모자랍니다. ${total}틸이 드는데 ${p.teal}틸이 있습니다. 비싼 것을 skip에 적거나, 틸이 생겼으면 room_plan을 다시 부르세요`)
    return { plan: p.plan, items, total }
  },
  detail: (_, { tr }, order) => (order
    ? `${tr('집에 가구 {0}개를 놓습니다. 모두 {1}틸을 씁니다.', order.items.length, order.total)}\n\n${order.items.map(x => `- ${x.item ? titled(x.name) : x.name}: ${x.from_inventory ? tr('인벤토리의 것') : tr('{0}틸', x.price)}`).join('\n')}`
    : tr('집 꾸미기로 이 땅에 놓은 가구(직접 하신 것도) 가운데 손대지 않은 것을 모두 인벤토리로 거둡니다. 산 값은 돌아오지 않습니다.')),
  names: (_, order) => (order?.items ?? []).flatMap(x => (x.item ? [{ shown: titled(x.name), item: x.item }] : [])), // 가려 받은 이름은 서버가 진짜 이름으로 바꿔 주인에게 보인다
  run: async (_, { server, memory }, order) => {
    const r = await server.make('room_furnish', order ? { plan: order.plan, pick: order.items.map(x => x.n - 1), total: order.total } : { undo: true })
    if (order) memory.plan = null // 한 번 쓴 목록으로 주인에게 다시 묻지 않는다
    return r
  },
})
