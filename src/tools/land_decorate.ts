import { obj, opt, pick, str, yes } from '../schema.ts'
import { listed } from './choices.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'land_decorate',
  about: '주인이 선 땅에 식물을 심는다. help의 decorate',
  input: obj({ theme: opt(str()), density: opt(pick(['low', 'mid', 'high'])), clear: opt(yes('치운다')) }),
  rule: 'ask',
  title: '땅 꾸미기',
  doing: '땅을 꾸미려는 참이에요',
  note: '지금 서 있는 내 땅의 식물을 바꿉니다. 전에 꾸민 식물은 새것으로 바뀝니다. 다른 사람에게도 보입니다.',
  async prepare({ theme, density, clear }, { server }) {
    if (!clear) await listed(server, 'decorate', { theme: 'themes', density: 'density' }, { theme, density }, theme === undefined ? 'theme을 적으세요' : null)
  },
})
