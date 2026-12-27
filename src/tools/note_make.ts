import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'note_make',
  about: '노트를 만든다',
  input: obj({ name: str(), text: str('8,000자까지') }),
  rule: 'allow',
  title: '노트 만들기',
  doing: '노트를 쓰고 있어요',
  named: true,
  run: (input, { server }) => server.make('note', input),
})
