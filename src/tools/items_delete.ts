import { arr, obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'items_delete',
  about: '내가 만든 것을 휴지통으로 옮긴다. 주인이 시킬 때만. help의 items',
  input: obj({ items: arr(str(), 'item 50개까지') }),
  rule: 'ask',
  title: '휴지통으로 옮기기',
  doing: '쓰지 않는 것을 치우려는 참이에요',
  destroys: true,
  detail: () => '', // 승인 글은 서버가 번호로 이름을 찾아 쓴다
  items: a => a.items,
})
