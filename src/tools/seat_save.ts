import { free, num, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'seat_save',
  about: '가구에 앉는 자세를 저장한다. 주인이 시킬 때만',
  input: obj({ object: str(), seat: opt(num()), fit: free('help의 sitting. null이면 지운다'), motion_item: opt(str()) }),
  rule: 'ask', // 언제나 묻는다. 서버의 PRE에도 넣지 않는다
  title: '가구에 자세 저장하기',
  doing: '가구에 자세를 저장하려는 참이에요',
  detail: () => '', // 승인 글은 서버가 가구의 이름과 바꾸기 전과 후의 자세를 적는다
  items: a => a, // 서버는 승인받은 것과 똑같은 입력만 받는다
})
