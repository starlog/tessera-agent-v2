import fs from 'node:fs'
import path from 'node:path'
import { strange } from '../files.ts'
import { BadTool, type ToolContext } from './tool.ts'

/** 일하는 폴더 안의 파일을 찾는다. 폴더 밖과 점으로 시작하는 것(.tessera, .env), mcp.json, settings.json에서 막은 것은 없는 것처럼 다룬다 */
export function workdir({ cwd, reads }: ToolContext) {
  const root = fs.realpathSync(cwd), { blocks } = reads()
  const hidden = (file: string) => {
    const rel = path.relative(root, file)
    return rel.split(path.sep).some(x => x.startsWith('.') || /^mcp\.json$/i.test(x)) || blocks(rel)
  }
  function inside(p = '.'): string {
    const at = path.resolve(root, p || '.')
    if (strange(at, [root])) throw new BadTool('일하는 폴더 안의 파일만 볼 수 있습니다')
    let file
    try { file = fs.realpathSync(at) } catch { throw new BadTool('파일이 없습니다') }
    const rel = path.relative(root, file)
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new BadTool('일하는 폴더 안의 파일만 볼 수 있습니다')
    if (rel && hidden(file)) throw new BadTool('볼 수 없게 막아 둔 파일입니다')
    return file
  }
  return { inside, hidden }
}
