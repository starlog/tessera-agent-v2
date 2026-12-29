import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'file_edit',
  about: '파일에서 old를 new로 한 곳 바꾼다. 먼저 파일을 읽는다',
  input: obj({ path: str('전체 경로'), old: str('한 곳에만 있는 글'), new: str() }),
  rule: 'allow',
  title: '파일 고치기',
  doing: '파일을 고치고 있어요',
  destroys: true,
  needs: 'write',
  prepare(input, { files }) { files.check.edit(input) },
  stricter: ({ files }, { path }) => (files.asks(path, 'write') ? 'ask' : 'allow'),
  run(input, { files, log }) {
    const r = files.edit(input)
    log(`file_edit: ${r.path}`)
    return r
  },
})
