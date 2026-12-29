import { obj, opt, pick, str, yes } from '../schema.ts'
import { listed, undoable } from './choices.ts'
import { BadTool, plainDetail, tool } from './tool.ts'

export default tool({
  name: 'land_decorate',
  about: '주인이 선 땅에 식물을 심는다. help의 decorate',
  input: obj({ theme: opt(str()), density: opt(pick(['low', 'mid', 'high'])), clear: opt(yes()) }),
  rule: 'ask',
  title: '땅 꾸미기',
  doing: '땅을 꾸미려는 참이에요',
  detail: ({ clear, ...rest }, { tr }) => (clear
    ? tr('지금 서 있는 내 땅에 꾸민 식물을 모두 치웁니다. 손으로 고친 것은 남습니다. 다른 사람에게도 보입니다.')
    : plainDetail(tr('지금 서 있는 내 땅의 식물을 바꿉니다. 전에 꾸민 식물은 새것으로 바뀝니다. 다른 사람에게도 보입니다.'), rest)),
  async prepare({ theme, density, clear }, { server }) {
    if (clear && (theme !== undefined || density !== undefined)) throw new BadTool('clear는 혼자 적습니다. 다시 심으려면 theme만 적으세요. 전에 꾸민 식물은 새것으로 바뀝니다')
    if (!clear) await listed(server, 'decorate', { theme: 'themes', density: 'density' }, { theme, density }, theme === undefined ? 'theme을 적으세요' : null)
    await undoable(server, clear ? 'decorate_clear' : 'decorate')
  },
})
