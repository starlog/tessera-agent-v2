import { num, obj, opt, pick, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'items',
  about: '주인의 인벤토리. 40개씩',
  input: obj({
    find: opt(str('이름의 일부')),
    type: opt(pick(['object', 'motion', 'texture', 'part', 'avatar', 'note', 'outfit'], '종류. part는 옷, outfit은 의상셋')),
    wearable: opt(yes('착용할 수 있는 것만')),
    unused: opt(yes('내가 만들었고 쓰지 않는 것만')),
    from: opt(num('앞 답의 next')),
  }),
  rule: 'allow',
  title: '인벤토리 보기',
  doing: '인벤토리를 살펴보고 있어요',
  reads: true,
})
