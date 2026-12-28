import { arr, num, obj, opt, pick, str, yes } from '../schema.ts'
import { show, tool } from './tool.ts'

export default tool({
  name: 'scene_view',
  about: '놓인 모습을 본다. help의 scene',
  input: obj({
    placed: opt(str('내가 놓은 물체. 적으면 at은 쓰지 않는다')),
    at: opt(arr(num(), '[x, z]')),
    from: opt(str('south, top 등')),
    distance: opt(num('1~40 m')),
    mode: opt(pick(['normal', 'ids', 'solid'])),
    eye: opt(yes('사람 눈높이')),
    lines: opt(yes('땅 구획 경계선')),
  }),
  rule: 'allow',
  title: '놓인 모습 보기',
  doing: '놓인 모습을 살펴보고 있어요',
  reads: true,
  async run(input, { server }) {
    const { picture, ...r } = await server.make('scene_view', input, 200_000)
    return show(r, { bytes: picture })
  },
})
