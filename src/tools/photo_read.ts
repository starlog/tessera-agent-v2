import { obj, str } from '../schema.ts'
import { sendPicture } from './picture.ts'
import { show, tool } from './tool.ts'

export default tool({
  name: 'photo_read',
  about: '주인이 붙인 그림을 본다',
  input: obj({ image_id: str() }),
  rule: 'allow',
  title: '그림 보기',
  doing: '그림을 보고 있어요',
  reads: true,
  async run({ image_id }, ctx) {
    await sendPicture(image_id, ctx) // 이 프로그램이 만든 미리보기는 서버가 아직 모른다
    const { picture, type, ...r } = await ctx.server.make('photo_read', { image_id }, 60_000)
    return show(r, { bytes: picture, mimeType: type })
  },
})
