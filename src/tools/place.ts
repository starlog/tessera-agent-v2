import { arr, num, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'place',
  about: '물건을 주인 앞에 놓는다',
  input: obj({ item: str(), distance: opt(num('앞 m. 기본 3')), at: opt(arr(num(), '0번 부품 [x, z]')), yaw: opt(num('도. 0이면 나란히 주인 쪽')) }),
  rule: 'ask',
  title: '세계에 놓기',
  doing: '세계에 놓으려는 참이에요',
  note: '세계에 놓습니다. 공방의 작업대 앞이면 작업대에 모양을 올립니다. 다른 사람에게도 보입니다.',
})
