import { obj } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'world_news',
  about: '한국과 세계의 시각, 날씨, 축제, 과제, 텃밭, 주인의 행사',
  input: obj({}),
  rule: 'allow',
  title: '게임 소식 보기',
  doing: '게임 소식을 살펴보고 있어요',
  reads: true,
})
