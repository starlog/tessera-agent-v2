import { arr, free, num, obj, opt, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

/** 세계의 public/js/huddata.js에 있는 HUD_POINTS와 같다. 도구 목록을 짧게 하려고 넣는 값에는 적지 않고, 틀리면 서버가 알려 준다 */
export const HUD_POINTS = ['topRight', 'topLeft', 'top', 'center', 'bottomLeft', 'bottom', 'bottomRight'] as const

/** rot의 값은 서버가 검사한다. 도구 목록을 짧게 하려고 숫자라고 적지 않는다 */
export default tool({
  name: 'hud',
  about: '물체를 주인의 화면에 붙이기, 떼기. help의 hud',
  input: obj({ item: opt(str()), point: opt(str()), off: opt(yes()), scale: opt(num()), rot: opt(arr(free())) }),
  rule: 'allow',
  title: '화면에 붙이기',
  doing: '화면에 붙일 것을 챙기고 있어요',
})
