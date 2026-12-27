import { num, obj, opt, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'walk_to',
  about: '걸어간다',
  input: obj({ who: opt(str('owner나 look의 사람(P1)')), place: opt(str('look의 places')), x: opt(num('0~256')), z: opt(num('0~256')), run: opt(yes()) }),
  rule: 'allow',
  title: '걸어가기',
  doing: '걸어가고 있어요',
  chat: 'too',
})
