import { num, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'seat_read',
  about: '가구의 자리, 닿을 곳, 고를 수 있는 자세를 읽는다. help의 sitting',
  input: obj({ object: str(), seat: opt(num()) }),
  rule: 'allow',
  title: '가구의 자리 살펴보기',
  doing: '가구의 자리를 살펴보고 있어요',
  reads: true,
  run: (input, { server }) => server.make('seat_read', input, 90_000),
})
