import { any, num, obj, opt, pick } from '../schema.ts'
import { BadTool, tool } from './tool.ts'

// 세계의 public/js/fitdata.js의 FIT_BASES, FIT_HANDS, FIT_FEET, FIT과 같다. 값은 서버가 다시 검사한다
export const BASES = ['upright', 'lean', 'crossed', 'forward', 'stretch'] as const
export const HANDS = ['arm', 'thigh', 'knee', 'free'] as const
export const FEET = ['floor', 'rest', 'free'] as const
export const TILT = { min: -40, max: 50 }, SPREAD = { min: 0, max: 35 }

export default tool({
  name: 'seat_pick',
  about: '앉은 자세의 값을 정한다. fit과 cannot 가운데 하나만 적는다',
  input: obj({ fit: opt(obj({ base: pick(BASES), hands: opt(obj({ l: opt(pick(HANDS)), r: opt(pick(HANDS)) })), feet: opt(pick(FEET)), tilt: opt(num(undefined, TILT)), spread: opt(num(undefined, SPREAD)), at: opt(any()) })), cannot: opt(pick(['cannot', 'unclear'])) }),
  rule: 'allow',
  title: '앉은 자세 고르기',
  doing: '자세를 고르고 있어요',
  seat: true,
  run(input, { server }) {
    const given = { ...(input.fit && { fit: input.fit }), ...(input.cannot && { cannot: input.cannot }) }
    if (Object.keys(given).length !== 1) throw new BadTool('fit과 cannot 가운데 하나만 적으세요')
    return server.make('seat_pick', given)
  },
})
