import { any, arr, obj } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'perms_set',
  about: '물건을 받은 사람의 권한을 정한다. 주인이 시킬 때만. help의 perms',
  input: obj({ set: arr(any(), 'help의 perms') }),
  rule: 'ask', // 언제나 묻는다. 서버의 PRE에도 넣지 않는다
  title: '다음 사용자 권한 바꾸기',
  doing: '다음 사용자 권한을 바꾸려는 참이에요',
  detail: () => '', // 승인 글은 서버가 이름과 바꾸기 전과 후의 권한을 찾아 쓴다
  items: a => a, // 서버는 승인받은 것과 똑같은 입력만 받는다
})
