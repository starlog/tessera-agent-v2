import { any, num, obj, opt, pick, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'market',
  about: '이용자 장터에 올리기, 값 바꾸기, 내리기. 주인이 시킬 때만. help의 market',
  input: obj({ do: pick(['list', 'sell', 'price', 'stop']), item: opt(str()), listing: opt(str()), price: opt(num()), name: opt(str()), desc: opt(str()), cat: opt(str()), next: opt(any('help의 perms')) }),
  rule: 'allow',
  title: '이용자 장터',
  doing: '장터 일을 준비하고 있어요',
  stricter: (_, input) => (input.do === 'list' ? 'allow' : 'ask'), // 보는 것만 묻지 않는다. settings.json의 allow로도 바꿀 수 없다
  kind: () => 'market', // 서버의 PRE에 없으므로 언제나 묻는다
  detail: () => '', // 승인 글은 서버가 이름, 값, 산 사람이 받을 권한을 찾아 쓴다
  items: a => a,
})
