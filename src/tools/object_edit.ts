import { any, obj, opt, str, yes } from '../schema.ts'
import { trial, undoable } from './choices.ts'
import { quoted, titled } from './seen.ts'
import type { TalkServer } from '../protocol/server.ts'
import { BadTool, plainDetail, tool } from './tool.ts'
import type { Seen } from './tool.ts'

/** 고칠 것. 세계에 놓인 물체이거나, 안에 든 것만 바꾸는 인벤토리의 상자 */
interface Target { seen: Seen; at: { object: string } | { item: string } }

/** use, placed, look에서 본 번호나 앞 대화의 번호. 이름과 자리를 서버에서 읽는다. 주인의 것이 아니면 서버가 까닭을 알린다 */
export async function found(server: TalkServer, object: string): Promise<Seen> {
  const r = await server.make('object_read', { object })
  if (typeof r.name !== 'string' || !Array.isArray(r.at)) throw new BadTool('모르는 물건입니다. object_read로 먼저 찾아보세요')
  return { name: r.name, x: Number(r.at[0]), z: Number(r.at[1]), mine: r.placed_by_me === true }
}

export default tool({
  name: 'object_edit',
  about: '놓인 주인의 물체를 고친다. 인벤토리의 상자는 item으로 안에 든 것만',
  input: obj({ object: opt(str()), item: opt(str('인벤토리의 것')), set: opt(any('help의 object_edit')), undo: opt(yes()) }),
  rule: 'ask',
  title: '내 물건 고치기',
  doing: '물건을 고치려는 참이에요',
  // 승인 화면에 번호가 아니라 이름을 보이려고, 본 것만 고친다
  async prepare({ object, item, set, undo }, { memory, server }): Promise<Target> {
    if (undo && set !== undefined) throw new BadTool('undo와 set은 함께 적지 않습니다')
    if ((object === undefined) === (item === undefined)) throw new BadTool('object와 item 가운데 하나만 적으세요')
    let target: Target
    if (item !== undefined) {
      const r = await server.make('object_read', { item })
      if (typeof r.name !== 'string') throw new BadTool('모르는 물건입니다. object_read로 먼저 찾아보세요')
      target = { seen: { name: r.name, x: 0, z: 0, mine: false }, at: { item } }
    } else target = { seen: memory.objects.get(object!) ?? await found(server, object!), at: { object: object! } }
    if (undo) await undoable(server, 'object', item ?? object)
    else await trial(server, 'object_edit', { ...target.at, set })
    return target
  },
  detail: ({ item, set, undo }, { tr }, { seen }) => (item !== undefined
    ? undo
      ? tr('인벤토리에 있는 내 물건 {0} 안에 든 것을 마지막으로 바꾸기 전으로 되돌립니다.', titled(seen.name))
      : plainDetail(tr('인벤토리에 있는 내 물건 {0} 안에 든 것을 바꿉니다. 되돌려 달라고 할 수 있습니다.', titled(seen.name)), set ?? {})
    : undo
      ? tr('내 물건 {0}을(를) 마지막으로 고치기 전으로 되돌립니다. 다른 사람에게도 보입니다.', quoted(seen))
      : plainDetail(tr('내 물건 {0}을(를) 고칩니다. 다른 사람에게도 보입니다. 되돌려 달라고 할 수 있습니다.', quoted(seen)), set ?? {})),
  names: (_, { seen, at }) => [{ shown: titled(seen.name), ...at }],
  async run({ object, set, undo }, { server, memory }, { seen, at }) {
    const r = await server.make('object_edit', { ...at, ...(undo ? { undo } : { set }) })
    if (r.at && object !== undefined && memory.objects.has(object)) memory.objects.set(object, { ...seen, name: r.name, x: r.at[0], z: r.at[1] }) // 옮긴 뒤에 다시 고치면 승인 화면에 새 자리를 보인다
    return r
  },
})
