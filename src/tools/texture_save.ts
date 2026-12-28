import { obj, str } from '../schema.ts'
import { BadTool, tool } from './tool.ts'

export default tool({
  name: 'texture_save',
  about: '그림을 텍스처로 저장한다. 틸 10개가 든다',
  input: obj({ image: str('img1 같은 image. image_id가 아니다'), name: str() }),
  rule: 'ask',
  title: '그림 저장',
  doing: '그림을 저장하고 있어요',
  named: true,
  note: '주인의 틸 10개를 씁니다.',
  prepare({ image }, { memory }) {
    const found = memory.images.get(image)
    if (!found) throw new BadTool('그림이 없습니다. image_draw로 다시 그리세요')
    return found
  },
  run: ({ name }, { server }, image) => server.upload('texture', image.bytes, name),
})
