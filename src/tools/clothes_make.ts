import { makeClothes } from '../craft/craft.mjs'
import { any, obj, opt, str, yes } from '../schema.ts'
import { keepPicture } from './picture.ts'
import { BadTool, show, tool } from './tool.ts'

export default tool({
  name: 'clothes_make',
  about: '옷에 새 무늬를 칠한다',
  input: obj({ base: str('items에서 pattern_for_clothes인 item'), name: str(), spec: any('help의 clothes'), preview: opt(yes()) }),
  rule: 'allow',
  title: '옷 무늬 칠하기',
  doing: '옷에 무늬를 칠하고 있어요',
  named: true,
  async run({ base, name, spec, preview }, ctx) {
    const { server } = ctx
    const b = await server.make('clothes', { item: base })
    if (typeof b.bytes !== 'string' && !/^clothes\/[a-z0-9-]+\.bin$/.test(String(b.file))) throw new BadTool('옷의 본을 받을 수 없습니다')
    const source = typeof b.bytes === 'string' ? Buffer.from(b.bytes, 'base64') : await server.asset(b.file)
    const m = makeClothes(source, { ...spec, name })
    const saved = preview ? { preview: true } : await server.upload('clothes', m.bytes, name), view = { bytes: m.view() }
    return show({ ...saved, image_id: keepPicture(view, ctx) }, view)
  },
})
