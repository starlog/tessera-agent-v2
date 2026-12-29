import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'take_back',
  about: '내가 놓은 물체를 거둔다. help의 place',
  input: obj({ placed: str() }),
  rule: 'allow',
  title: '물건 거두기',
  doing: '놓은 것을 거두고 있어요',
})
