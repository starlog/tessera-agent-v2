import { arr, num, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'move',
  about: '내가 놓은 물체를 옮기거나 돌린다. help의 place',
  input: obj({ placed: str(), at: opt(arr(num(), '0번 부품 [x, z]')), raise: opt(num('위로 m')), turn: opt(num('더 도는 도')) }),
  rule: 'allow',
  title: '물건 옮기기',
  doing: '자리를 옮기고 있어요',
  async run(input, { server, memory }) {
    const r = await server.make('move', input)
    memory.objects.set(r.placed, { name: r.name, x: r.x, z: r.z, mine: true })
    return r
  },
})
