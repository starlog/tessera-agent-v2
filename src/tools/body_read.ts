import { obj, opt, pick } from '../schema.ts'
import { BODY_PARTS, bodyPart } from './crafthelp.mjs'
import { keepPicture } from './picture.ts'
import { show, tool } from './tool.ts'

export default tool({
  name: 'body_read',
  about: '몸의 치수. 만들 것의 part만 읽는다',
  input: obj({ part: opt(pick(BODY_PARTS, '비우면 둘레와 길이')) }),
  rule: 'allow',
  title: '몸 치수 읽기',
  doing: '몸의 치수를 재고 있어요',
  reads: true,
  async run({ part }, ctx) {
    const { server, tongue } = ctx
    const { picture, ...info } = await server.make('body', {}, 120_000)
    const view = picture && (!part || part === 'skeleton') ? { bytes: picture as string } : undefined
    return show({ ...bodyPart(info, part, tongue), ...(view && { image_id: keepPicture(view, ctx) }) }, view) // 그림은 치수와 뼈대를 볼 때만 준다
  },
})
