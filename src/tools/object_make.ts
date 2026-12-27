import { any, obj } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'object_make',
  about: '스크립트, 자리, 효과가 있는 물체를 만든다',
  input: obj({ spec: any('help의 object') }),
  rule: 'allow',
  title: '물체 만들기',
  doing: '조각을 하나로 맞추고 있어요',
  run: ({ spec }, { server }) => server.make('object', { spec }),
})
