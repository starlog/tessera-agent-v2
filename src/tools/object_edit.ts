import { any, obj, opt, str, yes } from '../schema.ts'
import { quoted } from './seen.ts'
import { BadTool, plainDetail, tool } from './tool.ts'

export default tool({
  name: 'object_edit',
  about: '놓인 주인의 물건을 고친다',
  input: obj({ object: str('object_read의 object'), set: opt(any('help의 object_edit')), undo: opt(yes()) }),
  rule: 'ask',
  title: '내 물건 고치기',
  doing: '물건을 고치려는 참이에요',
  // 승인 화면에 번호가 아니라 이름을 보이려고, 본 것만 고친다
  prepare({ object }, { memory }) {
    const seen = memory.objects.get(object)
    if (!seen) throw new BadTool('모르는 물건입니다. object_read로 먼저 찾아보세요')
    return seen
  },
  detail: ({ set, undo }, { tr }, seen) => (undo
    ? tr('내 물건 {0}을(를) 마지막으로 고치기 전으로 되돌립니다. 다른 사람에게도 보입니다.', quoted(seen))
    : plainDetail(tr('내 물건 {0}을(를) 고칩니다. 다른 사람에게도 보입니다. 되돌려 달라고 할 수 있습니다.', quoted(seen)), set ?? {})),
  run: ({ object, set, undo }, { server }) => server.make('object_edit', { object, ...(undo ? { undo } : { set }) }),
})
