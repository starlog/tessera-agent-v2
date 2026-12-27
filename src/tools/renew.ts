import { obj, opt, str } from '../schema.ts'
import { quoted } from './seen.ts'
import { plainDetail, tool } from './tool.ts'

export default tool({
  name: 'renew',
  about: '놓은 물건을 새것으로 바꾼다',
  input: obj({ placed: str(), item: opt(str('다른 물건일 때만')) }),
  rule: 'ask',
  title: '고친 것으로 바꾸기',
  doing: '고친 것으로 바꾸고 있어요',
  // 주인이 놓은 것인지 묻기 전에 정한다. owned는 이름을 보여 주고 승인받은 것에만 붙인다
  prepare({ placed }, { memory }) {
    const seen = memory.objects.get(placed)
    return seen && !seen.mine ? seen : null
  },
  detail: (input, { tr }, owned) => plainDetail(owned
    ? tr('내가 놓은 물건 {0}을(를) 비서가 새로 만든 것으로 바꿉니다. 있던 것은 인벤토리로 돌아옵니다. 다른 사람에게도 보입니다.', quoted(owned))
    : tr('이미 세계에 놓은 물건을 고친 것으로 바꿉니다. 다른 사람에게도 보입니다. 고친 물건은 인벤토리에서 먼저 볼 수 있습니다.'), input),
  run: (input, { server }, owned) => server.make('renew', { ...input, ...(owned && { owned: true }) }),
})
