import { num, obj, opt, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'use',
  about: '문, 등 같은 물체를 누른다. 비우면 목록, open만 적으면 가까운 문. help의 act',
  input: obj({ object: opt(str()), part: opt(num()), open: opt(yes()), choice: opt(str()) }),
  rule: 'allow',
  title: '물건 쓰기',
  doing: '물건을 써 보고 있어요',
  chat: 'too',
  game: true,
  ms: 60_000,
})
