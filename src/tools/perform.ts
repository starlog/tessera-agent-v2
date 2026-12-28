import { obj, opt, pick, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'perform',
  about: '동작을 해 보이거나, as로 내 기본 동작을 바꾼다. help의 motion',
  input: obj({ item: opt(str()), as: opt(pick(['walk', 'run', 'idle'], '비우면 해 보임')) }),
  rule: 'allow',
  title: '동작 해 보이기',
  doing: '동작을 해 보이고 있어요',
})
