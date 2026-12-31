import { makeMotion } from '../craft/craft.mjs'
import { any, obj, opt, str, yes } from '../schema.ts'
import { trial } from './choices.ts'
import { keepPicture } from './picture.ts'
import { BadTool, show, tool } from './tool.ts'

export default tool({
  name: 'motion_make',
  about: '내 아바타의 춤이나 몸짓을 만든다. 반려동물은 pet_motion',
  input: obj({ name: str(), spec: any('help의 motion'), replace: opt(str('바꿀 내 동작의 item')), preview: opt(yes()) }),
  rule: 'allow',
  title: '동작 만들기',
  doing: '동작을 짜고 있어요',
  named: true,
  async run({ name, spec, replace, preview }, ctx) {
    const { server } = ctx
    if (replace === '') throw new BadTool('replace에는 내가 만든 동작의 item을 적습니다')
    const m = makeMotion(spec)
    if (replace) await trial(server, 'motion_make', { replace, kind: m.kind }) // 바꿀 수 없는 동작이면 preview에서도 알린다
    const saved = preview ? { preview: true } : await server.upload('motion', m.bytes, name, { ...(replace && { replace }) })
    const view = { bytes: m.view() }
    return show({ ...saved, image_id: keepPicture(view, ctx), seconds: m.dur, loop: m.loop, poses: m.report, ...(m.faces.length && { faces: m.faces }) }, view)
  },
})
