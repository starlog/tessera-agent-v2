import { obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'object_read',
  about: '주인의 물건을 읽는다. 비우면 둘레의 목록',
  input: obj({ object: opt(str()), item: opt(str('인벤토리의 것')), find: opt(str('이름의 일부')) }),
  rule: 'allow',
  title: '내 물건 살펴보기',
  doing: '물건을 살펴보고 있어요',
  reads: true,
  async run(input, { server, memory }) { // 본 것을 기억해 두었다가 고칠 때 승인 화면에 이름을 보인다
    const r = await server.make('object_read', input), { objects } = memory
    for (const x of r.objects ?? []) objects.set(x.object, { name: x.name, x: x.x, z: x.z, mine: x.placed_by_me === true })
    if (r.object) objects.set(r.object, { name: r.name, x: r.at[0], z: r.at[1], mine: objects.get(r.object)?.mine === true })
    return r
  },
})
