import { any, obj, opt, str } from '../schema.ts'
import { plainDetail, tool } from './tool.ts'

/** 밭에 물 주기는 놀이가 아니라 밭을 돌보는 일이다. farm_do와 똑같이 승인받고, 미리 승인하는 이름도 같다 */
const waters = (i: { game: string; do: string }) => i.game === 'angle' && i.do === 'water'

export default tool({
  name: 'play', // 놀이는 도구를 새로 만들지 않고 game에 이름을 더한다
  about: '주인과 놀이를 한다. help의 play',
  input: obj({ game: str(), do: str(), set: opt(any()) }),
  rule: 'allow',
  title: '함께 놀기',
  doing: '놀이를 준비하고 있어요',
  stricter: (_, input) => (waters(input) ? 'ask' : 'allow'),
  kind: input => (waters(input) ? 'farm_do' : ''), // 나머지 놀이에는 미리 승인할 이름이 없다
  detail: (input, { tr }) => (waters(input) ? tr('이 섬에 있는 내 밭을 모두 돌며 물을 줍니다.') : plainDetail(undefined, input)),
})
