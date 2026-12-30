import { num, obj, opt, pick, str } from '../schema.ts'
import { tool } from './tool.ts'

// cat의 목록은 help의 discover에 적고 서버가 검사한다. 도구 목록을 짧게 둔다
export default tool({
  name: 'discover',
  about: '이용자가 올린 게임과 장소 찾기(둘러보기). help의 discover',
  input: obj({ kind: opt(pick(['game', 'place'])), cat: opt(str()), find: opt(str()), people: opt(num()), view: opt(pick(['all', 'fav', 'mine'])), from: opt(num()) }),
  rule: 'allow',
  title: '둘러보기에서 찾기',
  doing: '갈 만한 곳을 찾아보고 있어요',
  reads: true,
})
