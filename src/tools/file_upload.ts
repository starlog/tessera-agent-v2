import fs from 'node:fs'
import { obj, pick, str } from '../schema.ts'
import { lookInside, TESSERA } from '../tesserafile.ts'
import { BadTool, plainDetail, tool } from './tool.ts'
import { workdir } from './workdir.ts'

export default tool({
  name: 'file_upload',
  about: '폴더의 GLB, 그림(틸 10개), .tessera를 올린다',
  input: obj({ path: str(), kind: pick(['model', 'texture', 'tessera']), name: str() }),
  rule: 'ask',
  local: true,
  title: '파일 올리기',
  doing: '파일을 올리고 있어요',
  // 일하는 폴더 안의 파일만. 바로가기를 따라 밖으로 나가지 못하게 한다. 승인받는 동안 바뀌지 않게 먼저 읽어 둔다
  prepare(a, ctx) {
    const file = workdir(ctx).inside(a.path), st = fs.statSync(file), whole = a.kind === 'tessera'
    if (!st.isFile()) throw new BadTool('파일이 아닙니다. 폴더 안은 file_list로 봅니다')
    if (st.size > (whole ? TESSERA.bytes : 8e6)) throw new BadTool(whole ? '40MB까지의 .tessera 파일만 올릴 수 있습니다' : '8MB까지의 파일만 올릴 수 있습니다')
    const bytes = fs.readFileSync(file), inside = whole ? lookInside(bytes) : null
    if (whole && !inside) throw new BadTool('.tessera 파일이 아니거나 손상되었습니다')
    return { bytes, inside }
  },
  detail(input, { tr }, { inside }) {
    if (!inside) return plainDetail(tr('이 컴퓨터의 파일을 Tessera에 올립니다. 그림은 틸 10개가 듭니다.'), input)
    const { parts, scripts, contents, images } = inside
    return plainDetail(`${tr('.tessera 파일의 물체를 내 인벤토리에 넣습니다.')}\n${tr('부품 {0}개, 스크립트 {1}개, 내용물 {2}개', parts, scripts, contents)}\n${tr('새 그림에 틸이 {0}개까지 듭니다.', images * 10)}`, input)
  },
  run: ({ kind, name }, { server }, { bytes, inside }) => server.upload(kind, bytes, name, inside ? { cost: inside.images * 10 } : undefined), // 승인 화면에 적은 틸보다 더 들면 서버가 거절한다
})
