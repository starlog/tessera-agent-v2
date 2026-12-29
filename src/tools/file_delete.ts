import { obj, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'file_delete',
  about: '파일이나 폴더를 휴지통으로 옮긴다',
  input: obj({ path: str('전체 경로') }),
  rule: 'allow',
  title: '파일 지우기',
  doing: '파일을 휴지통으로 옮기고 있어요',
  destroys: true,
  needs: 'delete',
  prepare(input, { files }) { files.check.remove(input) },
  stricter: ({ files }, { path }) => (files.asks(path, 'delete') ? 'ask' : 'allow'),
  run(input, { files, log }) {
    const r = files.remove(input)
    log(`file_delete: ${r.deleted}`)
    return r
  },
})
