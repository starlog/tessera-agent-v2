import { num, obj, opt, pick, str } from '../schema.ts'
import { BadTool, plainDetail, tool } from './tool.ts'

export default tool({
  name: 'farm_do',
  about: '텃밭을 돌본다. water_all은 이 섬의 밭 모두. help의 farm',
  input: obj({ do: pick(['water', 'water_all', 'pick', 'plant']), plot: opt(num()), crop: opt(str()) }),
  rule: 'ask',
  title: '텃밭 돌보기',
  doing: '텃밭을 돌보려는 참이에요',
  async prepare(input, { server }) {
    if (input.do === 'water_all' && input.plot !== undefined) throw new BadTool('water_all은 이 섬의 밭 모두라 plot을 적지 않습니다. 하나만이면 water를 쓰세요')
    if (input.do !== 'plant' && input.crop !== undefined) throw new BadTool('crop은 plant에만 적습니다')
    if (input.do === 'plant' && !input.crop?.trim()) throw new BadTool('plant에는 crop을 적으세요. 가진 씨앗은 world_news의 seeds에 있습니다')
    const r = await server.make('choices', { ...input, topic: 'farm' }, 10_000).catch(() => null) // 없는 밭이나 씨앗이면 묻기 전에 알린다. 마지막 검사는 서버가 한다
    if (r?.farm_error) throw new BadTool(String(r.farm_error))
  },
  detail: (input, { tr }) => (input.do === 'water_all' ? tr('이 섬에 있는 내 밭을 모두 돌며 물을 줍니다.') : plainDetail(tr('내 텃밭을 돌봅니다. 심으면 가방의 씨앗을 씁니다.'), input)),
  // 밭까지 걸어간다. 모두 물 주기는 서버의 놀이(angle)가 한다
  run: (input, { server }) => (input.do === 'water_all' ? server.make('play', { game: 'angle', do: 'water' }, 60_000) : server.make('farm_do', input, 60_000)),
})
