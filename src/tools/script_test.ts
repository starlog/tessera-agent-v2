import { any, arr, free, num, obj, opt, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'script_test',
  about: '놓기 전에 스크립트를 돌려 본다',
  input: obj({
    item: opt(str('만든 item')),
    script: opt(str('글만 시험할 때')),
    steps: opt(arr(any(), "{do:'touch',part:0}, {do:'wait',seconds:2} 등. help의 test")),
    users: opt(arr(free())),
    parts: opt(num()),
    detail: opt(yes()),
  }),
  rule: 'allow',
  title: '스크립트 돌려 보기',
  doing: '제대로 움직이는지 미리 돌려 보고 있어요',
  reads: true,
  ms: 120_000, // 서버가 한 번에 하나씩 하므로 앞의 것을 기다릴 수 있다
})
