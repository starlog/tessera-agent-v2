import { num, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'land_assets',
  about: '주인이 선 구획의 물체(에셋)',
  input: obj({ owner: opt(str('mine, others, public')), find: opt(str()), from: opt(num()) }),
  rule: 'allow',
  title: '땅의 에셋 보기',
  doing: '땅에 놓인 것을 살펴보고 있어요',
  reads: true,
  async run(input, { server, memory }) { // 주인의 것은 object_read로 본 것처럼 바로 고칠 수 있게 기억한다
    const r = await server.make('land_assets', input)
    for (const x of r.assets ?? []) if (x.owner === 'mine') memory.objects.set(x.object, { name: x.name, x: x.x, z: x.z, mine: x.placed_by_me === true })
    return r
  },
})
