import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'file_write',
  about: '파일을 새로 쓰거나 통째로 바꾼다',
  input: obj({ path: str('전체 경로'), content: str() }),
  rule: 'allow',
  title: '파일 쓰기',
  doing: '파일을 쓰고 있어요',
  destroys: true,
  needs: 'write',
  prepare(input, { files }) { files.check.write(input) },
  stricter: ({ files }, { path }) => (files.asks(path, 'write') ? 'ask' : 'allow'),
  run(input, { files, log }) {
    const r = files.write(input)
    log(`file_write: ${r.path}`)
    return r
  },
})
