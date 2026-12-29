import { obj, str } from '../schema.ts'
import { trial } from './choices.ts'
import { BadTool, tool } from './tool.ts'

export default tool({
  name: 'say',
  about: '소리 내어 말한다. 22m까지 들린다. 주인에게 할 답은 아니다',
  input: obj({ text: str('160자까지') }),
  rule: 'ask',
  async prepare({ text }, { server }) { // 주인이 승인한 말과 실제로 하는 말이 같아야 한다
    if (!text.trim()) throw new BadTool('text에 할 말을 적으세요')
    if (text.trim().length > 160) throw new BadTool(`text는 160자까지입니다. 지금 ${text.trim().length}자입니다`)
    await trial(server, 'say', { text }) // 지금 없는 별명이면 주인에게 묻기 전에 알린다
  },
  title: '말하기',
  doing: '말하려는 참이에요',
  note: '아바타가 소리 내어 말합니다. 둘레의 모든 사람이 듣습니다.',
})
