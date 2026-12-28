import { obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'script_log',
  about: '스크립트 상태와 오류',
  input: obj({ placed: opt(str('비우면 모두')) }),
  rule: 'allow',
  title: '스크립트 확인',
  doing: '잘 움직이는지 확인하고 있어요',
  reads: true,
})
