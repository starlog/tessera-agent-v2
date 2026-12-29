import fs from 'node:fs'
import path from 'node:path'
import { obj, opt, str } from '../schema.ts'
import { BadTool, tool } from './tool.ts'
import { workdir } from './workdir.ts'

const MAX = 500

export default tool({
  name: 'file_list',
  about: '일하는 폴더의 파일 목록을 본다',
  input: obj({ path: opt(str('비우면 일하는 폴더')) }),
  rule: 'allow',
  title: '파일 찾기',
  doing: '파일을 찾아보고 있어요',
  reads: true,
  bare: true,
  run(input, ctx) {
    const { inside, hidden } = workdir(ctx), at = inside(input.path)
    if (!fs.statSync(at).isDirectory()) throw new BadTool('폴더가 아닙니다. 파일은 file_read로 읽습니다')
    const names = fs.readdirSync(at, { withFileTypes: true }).filter(d => !hidden(path.join(at, d.name))).map(d => d.name + (d.isDirectory() ? '/' : ''))
    if (names.length > MAX) return `${names.slice(0, MAX).join('\n')}\n${ctx.ai('(모두 {0}개 가운데 앞의 {1}개만 보입니다)', names.length, MAX)}`
    return names.join('\n') || ctx.ai('(비어 있음)')
  },
})
