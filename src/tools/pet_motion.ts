import { any, obj, opt, pick, str, yes } from '../schema.ts'
import { show, tool } from './tool.ts'

// 서버 저장소의 public/js/petmotion.js, server/agentpet.js. 계산과 미리보기는 서버가 하고, 여기서는 전하기만 한다
export default tool({
  name: 'pet_motion',
  about: '반려동물의 새 동작을 만들고 가르친다. help의 pet, pet_motion',
  input: obj({
    do: pick(['pets', 'make', 'read', 'show', 'teach']),
    pet: opt(str()),
    name: opt(str()),
    spec: opt(any()),
    replace: opt(str()),
    preview: opt(yes()),
    item: opt(str()),
    cue: opt(str()),
    word: opt(str()),
  }),
  rule: 'allow',
  title: '반려동물 동작',
  doing: '반려동물의 동작을 짜고 있어요',
  async run(input, { server }) {
    const { picture, ...r } = await server.make('pet_motion', input)
    return show(r, picture ? { bytes: picture } : undefined)
  },
})
