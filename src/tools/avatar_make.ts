import { any, obj, opt, str, yes } from '../schema.ts'
import { atelier } from './atelier.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'avatar_make',
  about: 'VRM 아바타를 만든다',
  input: obj({ name: str(), spec: any('help의 avatar'), preview: opt(yes('검사만')) }),
  rule: 'allow',
  title: '아바타 만들기',
  doing: '아바타를 만들고 있어요',
  named: true,
  run: ({ name, spec, preview }, ctx) => atelier('avatar', { name, spec, preview: preview === true }, ctx),
})
