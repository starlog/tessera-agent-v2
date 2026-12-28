import { num, obj, opt, pick, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'farm_do',
  about: '텃밭 하나를 돌본다. 모두 물 주기는 play의 angle',
  input: obj({ do: pick(['water', 'pick', 'plant']), plot: opt(num()), crop: opt(str()) }),
  rule: 'ask',
  title: '텃밭 돌보기',
  doing: '텃밭을 돌보려는 참이에요',
  note: '내 텃밭을 돌봅니다. 심으면 가방의 씨앗을 씁니다.',
  ms: 60_000, // 밭까지 걸어간다
})
