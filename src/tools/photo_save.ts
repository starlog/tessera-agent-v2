import { obj, opt, str } from '../schema.ts'
import { sendPicture } from './picture.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'photo_save',
  about: '주인이 시키면 그림을 앨범에 저장한다',
  input: obj({ image_id: str(), name: opt(str()) }),
  rule: 'allow',
  title: '사진 저장',
  doing: '사진을 앨범에 넣고 있어요',
  async run(input, ctx) {
    await sendPicture(input.image_id, ctx)
    return ctx.server.make('photo_save', input, 60_000)
  },
})
