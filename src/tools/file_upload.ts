import fs from 'node:fs'
import { obj, pick, str } from '../schema.ts'
import { BadTool, tool } from './tool.ts'
import { workdir } from './workdir.ts'

export default tool({
  name: 'file_upload',
  about: '폴더의 GLB나 그림(틸 10개)을 올린다',
  input: obj({ path: str(), kind: pick(['model', 'texture']), name: str() }),
  rule: 'ask',
  local: true,
  title: '파일 올리기',
  doing: '파일을 올리고 있어요',
  note: '이 컴퓨터의 파일을 Tessera에 올립니다. 그림은 틸 10개가 듭니다.',
  // 일하는 폴더 안의 파일만. 바로가기를 따라 밖으로 나가지 못하게 한다. 승인받는 동안 바뀌지 않게 먼저 읽어 둔다
  prepare(a, ctx) {
    const file = workdir(ctx).inside(a.path), st = fs.statSync(file)
    if (!st.isFile()) throw new BadTool('파일이 아닙니다. 폴더 안은 file_list로 봅니다')
    if (st.size > 8e6) throw new BadTool('8MB까지의 파일만 올릴 수 있습니다')
    return fs.readFileSync(file)
  },
  run: ({ kind, name }, { server }, bytes) => server.upload(kind, bytes, name),
})
