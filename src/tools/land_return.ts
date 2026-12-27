import { arr, obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'land_return',
  about: '에셋을 제 주인에게 돌려보낸다. 주인이 시킬 때만. help의 assets',
  input: obj({ objects: arr(str()) }),
  rule: 'ask',
  title: '땅의 에셋 돌려보내기',
  doing: '땅에 놓인 것을 돌려보내려는 참이에요',
  destroys: true,
  detail: () => '', // 승인 글은 서버가 번호로 이름과 주인을 찾아 쓴다
  items: a => a.objects,
})
