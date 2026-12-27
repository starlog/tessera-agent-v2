import { redact } from '../policy/redact.ts'
import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'remember',
  about: '주인의 취향이나 사실을 기억한다',
  input: obj({ text: str('한 문장. 200자까지') }),
  rule: 'allow',
  title: '기억하기',
  doing: '기억해 두고 있어요',
  run: ({ text }, { server }) => server.make('remember', { text: redact(text) }),
})
