import { num, obj, opt, pick } from '../schema.ts'
import { trial } from './choices.ts'
import { BadTool, show, tool } from './tool.ts'

export default tool({
  name: 'screenshot',
  about: '화면이나 모습을 찍어 본다. help의 shot',
  input: obj({ of: opt(pick(['screen', 'owner', 'me'])), side: opt(pick(['front', 'back', 'left', 'right'])), distance: opt(num()) }),
  rule: 'ask',
  async prepare({ of, side, distance }, { server }) { // 어차피 안 될 일을 주인에게 묻지 않는다
    if (of !== 'owner' && of !== 'me' && (side !== undefined || distance !== undefined)) throw new BadTool('side와 distance는 of가 owner나 me일 때만 적습니다')
    if (distance !== undefined && !(distance >= 0.5 && distance <= 12)) throw new BadTool('distance는 0.5~12의 수입니다')
    await trial(server, 'screenshot', { of }) // 주인이 접속하지 않았거나, of가 me인데 주인이 나를 돌려보냈으면 찍을 수 없다
  },
  title: '스크린샷 찍기',
  doing: '화면을 찍어 보고 있어요',
  reads: true,
  async run(input, { server }) {
    const { picture, type, ...r } = await server.make('screenshot', input, 60_000)
    return show(r, { bytes: picture, mimeType: type })
  },
})
