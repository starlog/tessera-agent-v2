import { any, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'play', // 놀이는 도구를 새로 만들지 않고 game에 이름을 더한다
  about: '주인과 놀이를 한다. help의 play',
  input: obj({ game: str(), do: str(), set: opt(any()) }),
  rule: 'allow',
  title: '함께 놀기',
  doing: '놀이를 준비하고 있어요',
})
