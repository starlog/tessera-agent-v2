import { makeModel } from '../craft/craft.mjs'
import { any, obj, opt, str, yes } from '../schema.ts'
import { show, tool } from './tool.ts'

export default tool({
  name: 'model_make',
  about: '3D 모델을 만든다',
  input: obj({ name: str(), spec: any('help의 model'), part: opt(yes('object_make의 부품으로만 둔다')), preview: opt(yes()) }),
  rule: 'allow',
  title: '모델 만들기',
  doing: '모양을 만들고 있어요',
  named: true,
  async run({ name, spec, part, preview }, { server, memory, ai }) {
    const m = makeModel(spec, memory.images)
    const saved = preview ? { preview: true, tris: m.tris, size: m.size } : await server.upload('model', m.bytes, name, { part: part === true })
    return show({ ...saved, bottom: m.bottom, solids: m.solids, moves: m.moves?.jumps ? { ...m.moves, jumps: ai(String(m.moves.jumps)) } : m.moves }, { bytes: m.view() })
  },
})
