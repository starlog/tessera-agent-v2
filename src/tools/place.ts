import { arr, num, obj, opt, str } from '../schema.ts'
import { trial } from './choices.ts'
import { titled } from './seen.ts'
import { plainDetail, tool } from './tool.ts'

export default tool({
  name: 'place',
  about: '물체를 주인 앞에 놓는다. help의 place',
  input: obj({ item: str(), distance: opt(num()), at: opt(arr(num(), '0번 부품 [x, z]')), yaw: opt(num('도. 0은 주인이 보는 쪽의 반대')) }),
  rule: 'ask',
  title: '세계에 놓기',
  doing: '세계에 놓으려는 참이에요',
  // 승인 화면에 번호가 아니라 이름을 보인다. 없는 item이면 묻기 전에 까닭을 알린다
  async prepare(input, { server }) {
    const name = String((await server.make('object_read', { item: input.item })).name ?? '')
    await trial(server, 'place', input)
    return name
  },
  detail: (input, { tr }, name) => plainDetail(tr('{0}을(를) 세계에 놓습니다. 공방의 작업대 앞이면 작업대에 모양을 올립니다. 다른 사람에게도 보입니다.', titled(name)), input),
  names: ({ item }, name) => [{ shown: titled(name), item }],
  async run(input, { server, memory }) {
    const r = await server.make('place', input)
    if (r.placed) memory.objects.set(r.placed, { name: r.name, x: r.x, z: r.z, mine: true })
    return r
  },
})
