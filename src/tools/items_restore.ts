import { arr, num, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'items_restore',
  about: '휴지통에서 되돌린다. 비우면 목록',
  input: obj({ items: opt(arr(str())), from: opt(num()) }),
  rule: 'allow',
  title: '휴지통에서 되돌리기',
  doing: '휴지통에서 꺼내고 있어요',
})
