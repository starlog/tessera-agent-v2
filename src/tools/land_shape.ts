import { any, arr, obj, opt, yes } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'land_shape',
  about: '주인 땅의 높낮이를 바꾼다',
  input: obj({ edits: opt(arr(any(), 'help의 land')), undo: opt(yes()) }),
  rule: 'ask',
  title: '땅 모양 바꾸기',
  doing: '땅 모양을 바꾸려는 참이에요',
  note: '내 땅의 모양(높이)을 바꿉니다. 놓인 물건은 땅을 따라 움직이지 않습니다. 다른 사람에게도 보입니다. 되돌려 달라고 할 수 있습니다.',
})
