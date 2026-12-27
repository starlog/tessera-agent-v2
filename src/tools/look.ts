import { obj } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'look',
  about: '둘레를 본다: 섬, 주인과 그 땅, 빈자리, 물체, 사람, 내 옷',
  input: obj({}),
  rule: 'allow',
  title: '둘레 보기',
  doing: '주변을 둘러보고 있어요',
  reads: true,
  chat: 'too',
})
