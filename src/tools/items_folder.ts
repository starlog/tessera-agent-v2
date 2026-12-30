import { arr, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'items_folder',
  about: '인벤토리를 폴더로 정리한다. help의 folders',
  input: obj({
    items: opt(arr(str())),
    folder: opt(str()),
    make: opt(str()),
    in: opt(str()),
    rename: opt(str()),
  }),
  rule: 'allow',
  title: '폴더 정리하기',
  doing: '인벤토리를 정리하고 있어요',
})
