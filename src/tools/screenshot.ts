import { num, obj, opt, pick } from '../schema.ts'
import { show, tool } from './tool.ts'

export default tool({
  name: 'screenshot',
  about: '화면이나 모습을 찍어 본다. help의 shot',
  input: obj({ of: opt(pick(['screen', 'owner', 'me'])), side: opt(pick(['front', 'back', 'left', 'right'])), distance: opt(num()) }),
  rule: 'ask',
  title: '스크린샷 찍기',
  doing: '화면을 찍어 보고 있어요',
  reads: true,
  async run(input, { server }) {
    const { picture, type, ...r } = await server.make('screenshot', input, 60_000)
    return show(r, { bytes: picture, mimeType: type })
  },
})
