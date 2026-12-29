import fs from 'node:fs'
import { obj, str } from '../schema.ts'
import { BadTool, tool } from './tool.ts'
import { workdir } from './workdir.ts'

export default tool({
  name: 'file_read',
  about: '일하는 폴더의 글 파일을 읽는다',
  input: obj({ path: str() }),
  rule: 'allow',
  title: '파일 읽기',
  doing: '파일을 읽고 있어요',
  reads: true,
  bare: true,
  stricter: ({ reads }) => reads().rule,
  run(input, ctx) {
    const file = workdir(ctx).inside(input.path), st = fs.statSync(file)
    if (!st.isFile()) throw new BadTool('파일이 아닙니다. 폴더 안은 file_list로 봅니다')
    if (st.size > 1e6) throw new BadTool('1MB까지의 글 파일만 읽을 수 있습니다')
    const s = fs.readFileSync(file, 'utf8')
    if (s.includes('\0')) throw new BadTool('글 파일이 아닙니다')
    return s
  },
})
