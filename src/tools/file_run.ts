import { num, obj, opt, str } from '../schema.ts'
import { aiHidden, aiSay } from '../aiwords.ts'
import { BadTool, tool } from './tool.ts'

export default tool({
  name: 'file_run',
  about: '폴더에서 셸 명령 실행. 네트워크(localhost도)와 폴더 밖 쓰기는 안 된다',
  input: obj({ dir: str('전체 경로'), command: str(), minutes: opt(num('10까지. 기본 5')) }),
  rule: 'allow',
  prepare({ minutes }) { if (minutes !== undefined && !(minutes > 0 && minutes <= 10)) throw new BadTool('minutes는 10까지의 수입니다') },
  title: '명령 실행',
  doing: '명령을 실행하려는 참이에요',
  destroys: true,
  needs: 'run',
  stricter: ({ files }, { dir }) => (files.asksRun(dir) ? 'ask' : 'allow'),
  detail: (input, { files, tr }) => files.ask(input, tr),
  async run(input, { files, signal, log, tongue }) {
    log(`file_run: ${input.dir}`)
    const r = await files.run(input, signal)
    return { ...r, ...(r.stopped && { stopped: aiSay(tongue, r.stopped) }), ...(r.note && { note: aiSay(tongue, r.note) }), output: aiHidden(tongue, r.output) }
  },
})
