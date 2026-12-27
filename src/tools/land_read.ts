import { any, arr, num, obj, opt } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'land_read',
  about: '땅의 높이. edits로 바뀔 높이',
  input: obj({ at: opt(arr(num(), '다른 구획 [x, z]')), edits: opt(arr(any(), 'help의 land')) }),
  rule: 'allow',
  title: '땅 높이 보기',
  doing: '땅의 높낮이를 재고 있어요',
  reads: true,
})
