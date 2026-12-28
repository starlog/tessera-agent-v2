import { arr, num, obj, opt, str, yes } from '../schema.ts'
import { BadTool, tool } from './tool.ts'

export default tool({
  name: 'room_furnish',
  about: 'room_plan의 가구를 산다. 틸이 든다',
  input: obj({ plan: opt(str()), skip: opt(arr(num(), '뺄 가구의 n')), undo: opt(yes('거둔다. 산 값은 안 돌아온다')) }),
  rule: 'ask',
  title: '집 꾸미기',
  doing: '집을 꾸미려는 참이에요',
  // 승인 화면에 보일 것과 실제로 살 것을 같은 목록에서 정한다. AI가 적은 값은 쓰지 않는다
  prepare({ plan, skip = [], undo }, { memory }) {
    if (undo) return null
    const p = memory.plan
    if (!p || p.plan !== plan) throw new BadTool('그런 plan이 없습니다. room_plan을 먼저 부르세요')
    if (!skip.every(n => p.items.some(x => x.n === n))) throw new BadTool('skip에는 room_plan의 n을 적습니다')
    const items = p.items.filter(x => !skip.includes(x.n))
    if (!items.length) throw new BadTool('놓을 가구가 없습니다')
    return { plan: p.plan, items, total: items.reduce((sum, x) => sum + x.price, 0) }
  },
  detail: (_, { tr }, order) => (order
    ? `${tr('집에 가구 {0}개를 놓습니다. 모두 {1}틸을 씁니다.', order.items.length, order.total)}\n\n${order.items.map(x => `- ${x.name}: ${x.from_inventory ? tr('인벤토리의 것') : tr('{0}틸', x.price)}`).join('\n')}`
    : tr('비서가 놓은 가구 가운데 손대지 않은 것을 인벤토리로 거둡니다. 산 값은 돌아오지 않습니다.')),
  run: (_, { server }, order) => server.make('room_furnish', order ? { plan: order.plan, pick: order.items.map(x => x.n - 1), total: order.total } : { undo: true }),
})
