import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'say',
  about: '소리 내어 말한다. 모두가 듣는다. 주인에게 할 답은 아니다',
  input: obj({ text: str('200자까지') }),
  rule: 'ask',
  title: '말하기',
  doing: '말하려는 참이에요',
  note: '아바타가 소리 내어 말합니다. 둘레의 모든 사람이 듣습니다.',
})
