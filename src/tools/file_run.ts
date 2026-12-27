import { num, obj, opt, str } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'file_run',
  about: '폴더에서 셸 명령을 실행한다. 네트워크(localhost도)와 폴더 밖 쓰기는 안 된다',
  input: obj({ dir: str('전체 경로'), command: str(), minutes: opt(num('10까지. 기본 5')) }),
  rule: 'ask',
  title: '명령 실행',
  doing: '명령을 실행하려는 참이에요',
  destroys: true,
  needs: 'run',
  detail: (input, { files, tr }) => files.ask(input, tr),
  run(input, { files, signal, log }) {
    log(`file_run: ${input.dir}`)
    return files.run(input, signal)
  },
})
