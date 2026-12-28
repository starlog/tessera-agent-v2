import { arr, num, obj, opt, pick, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

/** 세계의 public/js/shared.js에 있는 ATTACH_POINTS와 같다 */
export const POINTS = ['skull', 'face', 'neck', 'chest', 'back', 'pelvis', 'handL', 'handR', 'armL', 'armR', 'footL', 'footR'] as const

export default tool({
  name: 'wear',
  about: '주인의 옷, 의상셋, 장신구, 아바타를 입거나 벗는다. help의 wear',
  input: obj({
    item: opt(str()),
    off: opt(yes('이것만 벗는다')),
    reset: opt(yes()),
    save: opt(str('의상셋 이름')),
    replace: opt(str('덮어쓸 셋')),
    point: opt(pick(POINTS, '장신구 자리')),
    offset: opt(arr(num(), '[x,y,z] m')),
    rot: opt(arr(num(), '[x,y,z] 도')),
    scale: opt(num()),
    hide_hair: opt(yes()),
  }),
  rule: 'allow',
  title: '옷 갈아입기',
  doing: '옷을 갈아입고 있어요',
})
