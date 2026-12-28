import { makeImage } from '../craft/craft.mjs'
import { any, obj } from '../schema.ts'
import { keepPicture } from './picture.ts'
import { show, tool } from './tool.ts'

export default tool({
  name: 'image_draw',
  about: '무늬나 그림을 그려 본다',
  input: obj({ spec: any('help의 image') }),
  rule: 'allow',
  title: '그림 그리기',
  doing: '그림을 그리고 있어요',
  reads: true,
  run({ spec }, ctx) { // 그림은 대화마다 기억해 두고 모델의 재질로 쓴다
    const { memory } = ctx
    const image = makeImage(spec), id = `img${++memory.drawn}`
    memory.images.set(id, image)
    if (memory.images.size > 20) memory.images.delete(memory.images.keys().next().value!)
    return show({ image: id, ...(image.frames && { frames: image.frames }), image_id: keepPicture(image, ctx) }, image)
  },
})
