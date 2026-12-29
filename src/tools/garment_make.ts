import { makeAccessory, makeShoes } from '../craft/craft.mjs'
import { any, obj, opt, str, yes } from '../schema.ts'
import { atelier } from './atelier.ts'
import { BadTool, tool } from './tool.ts'

export default tool({
  name: 'garment_make',
  about: '옷, 신발, 장신구를 짓는다. saved가 false면 problems를 고친다',
  input: obj({ name: str(), spec: any('help의 garment, shoes, jewelry'), preview: opt(yes()) }),
  rule: 'allow',
  title: '새 옷 짓기',
  doing: '옷을 짓고 있어요',
  named: true,
  async run({ name, spec, preview }, ctx) {
    if (spec.with_clothes !== undefined && typeof spec.with_clothes !== 'boolean') throw new BadTool('with_clothes는 true나 false입니다. 지금 내가 입은 옷 위에서 보려면 true를 적으세요')
    // 직접 적은 신발과 장신구는 모양을 먼저 올리고 그 번호로 짓는다
    let notes: string[] = []
    const last = async (bytes: Buffer) => (await ctx.server.upload('last', bytes, name)).last
    if (spec.kind === 'shoes' && ['shapes', 'left', 'right'].some(k => spec[k] !== undefined)) {
      const m = makeShoes(spec, ctx.memory.images)
      notes = m.notes
      spec = { kind: 'shoes', last: await last(m.bytes) }
    } else if (spec.kind === 'accessory') {
      const m = makeAccessory(spec, ctx.memory.images)
      notes = m.notes
      spec = { kind: 'accessory', last: await last(m.bytes), ...(spec.with_clothes === true && { with_clothes: true }) }
    }
    return atelier('garment', { name, spec, preview: preview === true }, ctx, notes)
  },
})
