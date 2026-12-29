import { num, obj, opt, str, yes } from '../schema.ts'
import { BadTool, tool } from './tool.ts'

export default tool({
  name: 'walk_to',
  about: '걸어간다. place, who, x와 z 중 하나만',
  input: obj({ who: opt(str('owner나 P1')), place: opt(str('look의 places')), x: opt(num()), z: opt(num()), run: opt(yes()) }),
  rule: 'allow',
  prepare({ who, place, x, z }) {
    if ([who !== undefined, place !== undefined, x !== undefined || z !== undefined].filter(Boolean).length !== 1) throw new BadTool('place, who, x와 z 가운데 하나만 적으세요')
    if (who === undefined && place === undefined && ![x, z].every(v => v !== undefined && v >= 0 && v <= 256)) throw new BadTool('x와 z는 함께 적고, 0~256입니다')
  },
  title: '걸어가기',
  doing: '걸어가고 있어요',
  chat: 'too',
})
