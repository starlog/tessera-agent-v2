import { any, num, obj, opt, str } from '../schema.ts'
import { show, tool } from './tool.ts'

export default tool({
  name: 'seat_try',
  about: '저장하지 않고 주인의 몸으로 앉혀 본다. 숫자와 그림',
  input: obj({ object: str(), seat: opt(num()), fit: any('help의 sitting'), motion_item: opt(str()) }),
  rule: 'allow',
  title: '앉은 자세 미리 보기',
  doing: '가구에 앉은 모습을 맞춰 보고 있어요',
  reads: true,
  async run(input, { server }) {
    const { picture, ...r } = await server.make('seat_try', input, 90_000)
    return picture ? show(r, { bytes: picture }) : r
  },
})
