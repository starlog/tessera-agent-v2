import { obj, opt, str, yes } from '../schema.ts'
import { listed, undoable } from './choices.ts'
import { BadTool, plainDetail, tool } from './tool.ts'

export default tool({
  name: 'land_music',
  about: '주인이 선 땅에 음악을 튼다. 먼저 help의 music에서 고른다',
  input: obj({ song: opt(str()), radio: opt(str()), url: opt(str()), title: opt(str()), off: opt(yes()) }),
  rule: 'ask',
  title: '음악 바꾸기',
  doing: '음악을 바꾸려는 참이에요',
  async prepare({ song, radio, url, title, off }, { server }) {
    const given = [song, radio, url].filter(v => v !== undefined).length
    if (off) { if (given || title !== undefined) throw new BadTool('off는 혼자 적습니다. 다른 음악으로 바꾸려면 off 없이 고르세요'); await undoable(server, 'music_off'); return }
    if (title !== undefined && (url === undefined || title.length > 60)) throw new BadTool('title은 url과 함께 60자까지 적습니다')
    if (url !== undefined) { // 주소의 검사는 서버의 것을 쓴다. 서버에 닿지 못하면 지나가고, 마지막 검사도 서버가 한다
      if (given > 1) throw new BadTool('song, radio, url 가운데 하나만 적으세요')
      const r = await server.make('choices', { topic: 'music', url }, 10_000).catch(() => null)
      if (r?.url_error) throw new BadTool(String(r.url_error))
      await undoable(server, 'music')
      return
    }
    await listed(server, 'music', { song: 'songs', radio: 'radios' }, { song, radio }, (song === undefined) === (radio === undefined) ? 'song, radio, url 가운데 하나만 적으세요' : null)
    await undoable(server, 'music')
  },
  detail: (input, { tr }) => (input.url === undefined ? '' : tr('목록에 없는 인터넷 방송입니다. 듣는 사람의 IP 주소가 그 방송 서버에 전해집니다(듣기 전에 한 사람씩 묻습니다).') + '\n')
    + plainDetail(tr('지금 서 있는 내 땅의 음악을 바꿉니다. 그 땅에 있는 모두가 듣습니다.'), input),
  kind: ({ url }) => (url === undefined ? 'land_music' : 'land_radio'),
})
