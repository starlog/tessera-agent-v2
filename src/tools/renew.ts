import { obj, opt, str } from '../schema.ts'
import { trial } from './choices.ts'
import { found } from './object_edit.ts'
import { quoted, titled } from './seen.ts'
import { plainDetail, tool } from './tool.ts'

export default tool({
  name: 'renew',
  about: '놓은 물체를 새것으로 바꾼다. help의 place',
  input: obj({ placed: str(), item: opt(str('다른 물체일 때만')) }),
  rule: 'ask',
  title: '고친 것으로 바꾸기',
  doing: '고친 것으로 바꾸고 있어요',
  // 주인이 놓은 것인지 묻기 전에 정한다. owned는 이름을 보여 주고 승인받은 것에만 붙인다
  async prepare(input, { memory, server }) {
    // 앞 대화나 look에서 본 번호도 있고, 그사이 바뀌었을 수도 있어 서버에서 읽는다. 읽지 못하면 까닭은 trial이 알린다
    const seen = await found(server, input.placed).catch(() => null) ?? memory.objects.get(input.placed), owned = seen && !seen.mine ? seen : null
    await trial(server, 'renew', { ...input, ...(owned && { owned: true }) })
    const name = async (q: object) => titled((await server.make('object_read', q)).name)
    const old = seen ? titled(seen.name) : await name({ object: input.placed })
    return { owned, old, was: seen ? quoted(seen) : old, now: input.item ? await name({ item: input.item }) : null }
  },
  detail: (input, { tr }, { owned, was, now }) => plainDetail([owned
    ? tr('내가 놓은 물건 {0}을(를) 비서가 새로 만든 것으로 바꿉니다. 있던 것은 인벤토리로 돌아옵니다. 다른 사람에게도 보입니다.', was)
    : tr('비서가 세계에 놓은 {0}을(를) 고친 것으로 바꿉니다. 다른 사람에게도 보입니다. 고친 물건은 인벤토리에서 먼저 볼 수 있습니다.', was), now && tr('바꿔 놓을 것: {0}', now)].filter(Boolean).join('\n'), input),
  names: ({ placed, item }, { old, now }) => [{ shown: old, object: placed }, ...(now && item ? [{ shown: now, item }] : [])],
  async run(input, { server, memory }, { owned }) {
    const r = await server.make('renew', { ...input, ...(owned && { owned: true }) }), seen = memory.objects.get(input.placed)
    if (seen) memory.objects.set(r.placed, { ...seen, name: r.name, ...(r.x !== undefined && { x: r.x, z: r.z }), mine: true })
    return r
  },
})
