import { obj } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'placed',
  about: '내가 놓은 물건들',
  input: obj({}),
  rule: 'allow',
  title: '놓은 물건 보기',
  doing: '놓아 둔 것을 살펴보고 있어요',
  reads: true,
})
