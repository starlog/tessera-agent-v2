import fs from 'node:fs'
import path from 'node:path'
import { strange } from '../files.ts'
import { obj, opt, pick, str } from '../schema.ts'
import { isTessera } from '../tesserafile.ts'
import { BadTool, tool } from './tool.ts'
import { workdir } from './workdir.ts'

/** 물체의 이름을 파일의 이름으로 쓴다. 이름은 이용자가 지은 것이라 글자와 숫자만 남긴다 */
const plain = (name: string) => name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40).trim() || 'object'

export default tool({
  name: 'object_download',
  about: '주인의 물체를 폴더에 저장한다. tessera는 스크립트까지',
  input: obj({ item: opt(str('인벤토리의 것')), object: opt(str()), format: pick(['glb', 'tessera']), file: opt(str('파일 이름')) }),
  rule: 'ask',
  local: true,
  title: '물체 내려받기',
  doing: '물체를 파일로 받고 있어요',
  // 받아도 되는지와 저장할 이름을 먼저 정한다. 안 될 일이면 주인에게 묻지 않고, 승인 화면에서 본 자리에만 쓴다
  async prepare({ item, object, format, file }, ctx) {
    if ((item === undefined) === (object === undefined)) throw new BadTool('item과 object 가운데 하나만 적으세요')
    if (file !== undefined && (!/^[\p{L}\p{N}_][\p{L}\p{N} ._-]*$/u.test(file) || file.length > 80)) throw new BadTool('file은 폴더 없이 파일 이름만 적습니다. 글자, 숫자, 빈칸, -, _, .을 80자까지 쓸 수 있습니다')
    const root = fs.realpathSync(ctx.cwd), { hidden } = workdir(ctx), { name } = await ctx.server.make('object_download', { item, object, format, check: true })
    const base = file === undefined ? plain(String(name)) : file.replace(new RegExp(`\\.${format}$`, 'i'), '')
    for (let i = 1; i < (file === undefined ? 1000 : 2); i++) {
      const to = path.join(root, `${base}${i > 1 ? `-${i}` : ''}.${format}`)
      if (strange(to, [root]) || hidden(to)) throw new BadTool('쓸 수 없게 막아 둔 파일 이름입니다. 다른 이름을 file에 적으세요')
      if (!fs.lstatSync(to, { throwIfNoEntry: false })) return { name: String(name), to }
    }
    throw new BadTool('같은 이름의 파일이 이미 있습니다. 다른 이름을 file에 적으세요')
  },
  detail: ({ format }, { tr }, { name, to }) => `${format === 'glb' ? tr('내 물체 {0}을(를) GLB 파일로 받아 이 컴퓨터에 저장합니다.', name) : tr('내 물체 {0}을(를) 스크립트와 내용물까지 담은 .tessera 파일로 받아 이 컴퓨터에 저장합니다.', name)}\n${tr('저장할 곳: {0}', to)}`,
  async run({ item, object, format }, { server, signal, log }, { to }) {
    const r = await server.make('object_download', { item, object, format }, 200_000), bytes = Buffer.from(String(r[format] ?? ''), 'base64') // 서버에서 차례를 기다릴 수 있다
    if (signal.aborted) throw new BadTool('끝난 일입니다')
    if (format === 'glb' ? bytes.toString('latin1', 0, 4) !== 'glTF' : !isTessera(bytes)) throw new BadTool('서버가 준 파일의 형식이 달라 저장하지 않았습니다')
    try { fs.writeFileSync(to, bytes, { flag: 'wx' }) } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new BadTool('같은 이름의 파일이 이미 있습니다. 다른 이름을 file에 적으세요')
      throw e
    }
    log(`object_download: ${to}`)
    return { saved: path.basename(to), folder: path.dirname(to), name: r.name, bytes: bytes.length }
  },
})
