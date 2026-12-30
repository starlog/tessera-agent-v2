import { num, obj, opt, pick, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'items',
  about: '주인의 인벤토리. 40개씩',
  input: obj({
    find: opt(str()),
    type: opt(pick(['object', 'motion', 'texture', 'part', 'avatar', 'note', 'outfit'], 'part는 옷과 지은 장신구, outfit은 의상셋')),
    wearable: opt(yes()),
    unused: opt(yes('내가 만들었고 쓰지 않는 것만')),
    folder: opt(str()),
    from: opt(num()),
  }),
  rule: 'allow',
  title: '인벤토리 보기',
  doing: '인벤토리를 살펴보고 있어요',
  reads: true,
})
