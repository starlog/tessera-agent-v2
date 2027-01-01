import { makeAccessory, makeShoes } from '../craft/craft.mjs'
import { any, obj, opt, str, yes } from '../schema.ts'
import { atelier } from './atelier.ts'
import { BadTool, tool } from './tool.ts'

export default tool({
  name: 'garment_make',
  about: '옷, 모자, 신발, 장신구, 머리, 문신, 화장을 짓는다. saved가 false면 problems를 고친다',
  input: obj({ name: str(), spec: any('help의 garment'), replace: opt(str('고칠 내 머리나 문신의 item')), preview: opt(yes()) }),
  rule: 'allow',
  title: '새 옷 짓기',
  doing: '옷을 짓고 있어요',
  named: true,
  async run({ name, spec, replace, preview }, ctx) {
    if (replace !== undefined && spec.kind !== 'hair' && spec.kind !== 'skin') throw new BadTool('replace는 머리카락(kind: hair)과 피부 그림(kind: skin)을 고칠 때만 씁니다')
    if (replace === '') throw new BadTool('replace에는 내가 지은 머리카락이나 피부 그림의 item을 적습니다')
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
    return atelier('garment', { name, spec, ...(replace && { replace }), preview: preview === true }, ctx, notes)
  },
})
