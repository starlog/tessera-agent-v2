import { arr, obj, opt, str } from '../schema.ts'
import { sendPicture } from './picture.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'photo_show',
  about: '주인에게 그림을 보여 준다. help의 shot',
  input: obj({ images: arr(obj({ image_id: str(), caption: opt(str()) }), undefined, { max: 4 }) }),
  rule: 'allow',
  title: '사진 보여 주기',
  doing: '사진을 보여 주려고 해요',
  async run({ images }, ctx) {
    for (const { image_id } of images) await sendPicture(image_id, ctx)
    return ctx.server.make('photo_show', { images })
  },
})
