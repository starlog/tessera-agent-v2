import { arr, num, obj, opt, pick, str, yes } from '../schema.ts'
import { BadTool, tool } from './tool.ts'

// 서버 저장소의 public/js/petdata.js의 PET_ACTS, PET_CUES, PET_WAYS, PET_TEACH와 같다. 값은 서버가 다시 검사한다
export const ACTS = ['come', 'go', 'circle', 'sit', 'lie', 'sleep', 'look', 'spin', 'roll', 'hop', 'dance', 'shake', 'trick'] as const
export const CUES = ['word', 'sit', 'dance', 'wave', 'pat'] as const
export const WAYS = ['ahead', 'left', 'right', 'back'] as const
const steps = arr(obj({ act: pick(ACTS), to: opt(arr(str(undefined, { max: 20 }), undefined, { max: 3 })), way: opt(pick(WAYS)), run: opt(yes()), sec: opt(num(undefined, { min: 1, max: 60 })) }), undefined, { max: 4 })

export default tool({
  name: 'pet_order',
  about: '반려동물이 할 일을 정한다. now, teach, cannot 가운데 하나만 적는다',
  input: obj({ now: opt(steps), teach: opt(obj({ cue: pick(CUES), word: opt(str(undefined, { max: 12 })), do: steps })), cannot: opt(pick(['cannot', 'unclear'])) }),
  rule: 'allow',
  title: '반려동물에게 시키기',
  doing: '반려동물의 말을 듣고 있어요',
  pet: true,
  run(input, { server }) {
    const given = { ...(input.now?.length && { now: input.now }), ...(input.teach && { teach: input.teach }), ...(input.cannot && { cannot: input.cannot }) } // 쓰지 않는 칸을 빈 목록으로 채우는 모델이 있다
    if (Object.keys(given).length !== 1) throw new BadTool('now, teach, cannot 가운데 하나만 적으세요')
    return server.make('pet_order', given)
  },
})
