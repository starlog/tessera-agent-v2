import { obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'forget',
  about: '기억을 지운다. 비우면 목록',
  input: obj({ id: opt(str()) }),
  rule: 'allow',
  title: '기억 지우기',
  doing: '기억을 지우고 있어요',
  run: ({ id }, { server }) => (id === undefined ? server.make('memories', {}) : server.make('forget', { id })),
})
