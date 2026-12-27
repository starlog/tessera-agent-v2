import { obj, opt, str, yes } from '../schema.ts'
import { listed } from './choices.ts'
import { plainDetail, tool } from './tool.ts'

export default tool({
  name: 'land_music',
  about: '주인이 선 땅에 음악을 튼다. 먼저 help의 music에서 고른다',
  input: obj({ song: opt(str()), radio: opt(str()), url: opt(str('방송 https 주소')), title: opt(str()), off: opt(yes('끈다')) }),
  rule: 'ask',
  title: '음악 바꾸기',
  doing: '음악을 바꾸려는 참이에요',
  async prepare({ song, radio, url, off }, { server }) {
    if (off || url !== undefined) return
    await listed(server, 'music', { song: 'songs', radio: 'radios' }, { song, radio }, (song === undefined) === (radio === undefined) ? 'song이나 radio를 하나만 적으세요' : null)
  },
  detail: (input, { tr }) => (input.url === undefined ? '' : tr('목록에 없는 인터넷 방송입니다. 듣는 사람의 IP 주소가 그 방송 서버에 전해집니다(듣기 전에 한 사람씩 묻습니다).') + '\n')
    + plainDetail(tr('지금 서 있는 내 땅의 음악을 바꿉니다. 그 땅에 있는 모두가 듣습니다.'), input),
  kind: ({ url }) => (url === undefined ? 'land_music' : 'land_radio'),
})
