import { obj } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'leave',
  about: '세계에서 나간다. 몸을 쓰면 다시 들어온다',
  input: obj({}),
  rule: 'allow',
  title: '세계에서 나가기',
  doing: '나갈 준비를 하고 있어요',
  chat: 'too',
})
