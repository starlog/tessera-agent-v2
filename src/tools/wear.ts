import { arr, num, obj, opt, pick, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

/** 세계의 public/js/shared.js에 있는 ATTACH_POINTS와 같다 */
export const POINTS = ['skull', 'face', 'neck', 'chest', 'back', 'pelvis', 'handL', 'handR', 'armL', 'armR', 'footL', 'footR'] as const

/** 세계의 public/js/gripdata.js에 있는 GRAB의 범위와 같다 */
export const GRAB = { tilt: { min: -45, max: 45 }, slide: { min: -0.3, max: 0.3 }, tight: { min: 0, max: 1 } }

export default tool({
  name: 'wear',
  about: '옷, 의상셋, 장신구, 아바타 착용. help의 wear',
  input: obj({
    item: opt(str()),
    off: opt(yes()),
    reset: opt(yes()),
    save: opt(str('셋 이름')),
    replace: opt(str()),
    point: opt(pick(POINTS)),
    offset: opt(arr(num())),
    rot: opt(arr(num())),
    scale: opt(num()),
    hide_hair: opt(yes()),
    hood: opt(pick(['up', 'down'] as const)),
    sway: opt(num()),
    grab: opt(obj({ tilt: opt(num('', GRAB.tilt)), slide: opt(num('', GRAB.slide)), tight: opt(num('', GRAB.tight)) })), // 손에 쥔 것의 미세 조정. help의 grip
  }),
  rule: 'allow',
  title: '옷 갈아입기',
  doing: '옷을 갈아입고 있어요',
})
