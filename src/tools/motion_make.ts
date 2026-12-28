import { makeMotion } from '../craft/craft.mjs'
import { any, obj, opt, str, yes } from '../schema.ts'
import { keepPicture } from './picture.ts'
import { BadTool, show, tool } from './tool.ts'

export default tool({
  name: 'motion_make',
  about: '춤이나 몸짓을 만든다',
  input: obj({ name: str(), spec: any('help의 motion'), replace: opt(str('내가 만든 동작의 item. 그 내용을 바꾼다')), preview: opt(yes()) }),
  rule: 'allow',
  title: '동작 만들기',
  doing: '동작을 짜고 있어요',
  named: true,
  async run({ name, spec, replace, preview }, ctx) {
    const { server } = ctx
    if (replace === '') throw new BadTool('replace에는 내가 만든 동작의 item을 적습니다')
    const m = makeMotion(spec)
    const saved = preview ? { preview: true } : await server.upload('motion', m.bytes, name, { ...(replace && { replace }) })
    const view = { bytes: m.view() }
    return show({ ...saved, image_id: keepPicture(view, ctx), seconds: m.dur, loop: m.loop, poses: m.report, ...(m.faces.length && { faces: m.faces }) }, view)
  },
})
