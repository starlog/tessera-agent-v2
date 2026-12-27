import fs from 'node:fs'
import path from 'node:path'
import { obj, pick, str } from '../schema.ts'
import { BadTool, tool } from './tool.ts'

export default tool({
  name: 'file_upload',
  about: '폴더의 GLB나 그림을 올린다',
  input: obj({ path: str(), kind: pick(['model', 'texture']), name: str() }),
  rule: 'ask',
  title: '파일 올리기',
  doing: '파일을 올리고 있어요',
  note: '이 컴퓨터의 파일을 Tessera에 올립니다. 그림은 틸 10개가 듭니다.',
  // 일하는 폴더 안의 파일만. 바로가기를 따라 밖으로 나가지 못하게 한다. 승인받는 동안 바뀌지 않게 먼저 읽어 둔다
  prepare(a, { cwd }) {
    let file
    try { file = fs.realpathSync(path.resolve(cwd, a.path)) } catch { throw new BadTool('파일이 없습니다') }
    const rel = path.relative(fs.realpathSync(cwd), file)
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).some(p => p.startsWith('.'))) throw new BadTool('일하는 폴더 안의 파일만 올릴 수 있습니다')
    const st = fs.statSync(file)
    if (!st.isFile() || st.size > 8e6) throw new BadTool('8MB까지의 파일만 올릴 수 있습니다')
    return fs.readFileSync(file)
  },
  run: ({ kind, name }, { server }, bytes) => server.upload(kind, bytes, name),
})
