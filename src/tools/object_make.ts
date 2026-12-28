import { any, obj, opt, yes } from '../schema.ts'
import { show, tool } from './tool.ts'

export default tool({
  name: 'object_make',
  about: '도형과 모델로 물체를 만든다. name과 replace도 spec에 적는다',
  input: obj({ spec: any('help의 object'), preview: opt(yes()) }),
  rule: 'allow',
  title: '물체 만들기',
  doing: '조각을 하나로 맞추고 있어요',
  async run({ spec, preview }, { server }) {
    if (!preview) return server.make('object', { spec })
    const { picture, ...r } = await server.make('object', { spec, preview }, 200_000) // 놓지 않고 그린 모습
    return show(r, { bytes: picture })
  },
})
