import { num, obj, opt, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'walk_to',
  about: '걸어간다. place, who, x와 z 중 하나만',
  input: obj({ who: opt(str('owner나 P1')), place: opt(str('look의 places')), x: opt(num('0~256')), z: opt(num()), run: opt(yes()) }),
  rule: 'allow',
  title: '걸어가기',
  doing: '걸어가고 있어요',
  chat: 'too',
})
