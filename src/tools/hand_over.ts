import { obj } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'hand_over',
  about: '주인이 방금 한 말을 비서 창의 비공개 대화로 넘긴다. 메일, 일정, 웹, 파일, 만들기, 기억처럼 여기 없는 도구가 필요할 때 부른다. 결과는 여기로 오지 않는다',
  input: obj({}),
  rule: 'allow',
  title: '비서 창으로 넘기기',
  doing: '비서 창으로 넘기고 있어요',
  chat: 'only',
  async run(_, { server, handedOver }) {
    const r = await server.make('hand_over', {})
    handedOver()
    return r
  },
})
