import { any, arr, obj, opt, yes } from '../schema.ts'
import { undoable } from './choices.ts'
import { BadTool, plainDetail, tool } from './tool.ts'

export default tool({
  name: 'land_shape',
  about: '주인 땅의 높낮이를 바꾼다',
  input: obj({ edits: opt(arr(any(), 'help의 land')), undo: opt(yes()) }),
  rule: 'ask',
  async prepare({ edits, undo }, { server }) { // 안 될 값이면 주인에게 묻기 전에 까닭을 알린다. 재는 것은 만드는 횟수에 들지 않는다
    if (undo) { if (edits !== undefined) throw new BadTool('undo와 edits는 함께 적지 않습니다'); await undoable(server, 'land'); return }
    if (!edits?.length) throw new BadTool('edits에는 바꿀 것을 1~12개 적습니다')
    await server.make('land_read', { edits }, 20_000)
  },
  title: '땅 모양 바꾸기',
  doing: '땅 모양을 바꾸려는 참이에요',
  detail: ({ undo, edits }, { tr }) => (undo
    ? tr('비서가 마지막으로 바꾼 땅의 모양(높이)을 되돌립니다. 놓인 물건은 땅을 따라 움직이지 않습니다. 다른 사람에게도 보입니다.')
    : plainDetail(tr('내 땅의 모양(높이)을 바꿉니다. 놓인 물건은 땅을 따라 움직이지 않습니다. 다른 사람에게도 보입니다. 되돌려 달라고 할 수 있습니다.'), { edits })),
})
