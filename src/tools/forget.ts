import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'forget',
  about: '기억을 지운다',
  input: obj({ id: str() }),
  rule: 'allow',
  title: '기억 지우기',
  doing: '기억을 지우고 있어요',
})
