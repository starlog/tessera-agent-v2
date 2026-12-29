import { obj, opt, pick, str } from '../schema.ts'
import { HELP, helpOf, LISTS, SCRIPT_TOPICS, scriptPart } from './crafthelp.mjs'
import { BadTool, tool } from './tool.ts'

const TOPICS = [...Object.keys(HELP), ...SCRIPT_TOPICS]

export default tool({
  name: 'help',
  about: '쓰는 법. 필요한 주제만 읽는다',
  input: obj({ topic: pick(TOPICS), find: opt(str('찾을 함수')) }),
  rule: 'allow',
  title: '만드는 법 읽기',
  doing: '어떻게 만들지 살펴보고 있어요',
  reads: true,
  async run({ topic, find }, { server, tongue, ai }) {
    if (SCRIPT_TOPICS.includes(topic)) {
      const got = await server.make('script', find === undefined ? {} : { find })
      if (find !== undefined && !got.functions?.length && !got.text?.length) throw new BadTool('찾은 것이 없습니다. 함수 이름이나 짧은 낱말 하나로 찾거나, find 없이 읽으세요')
      return scriptPart(got, topic, tongue)
    }
    if (find !== undefined) throw new BadTool('find는 스크립트의 주제에서만 씁니다. 빼고 부르면 이 주제를 모두 읽습니다')
    if (LISTS.includes(topic)) return ai('{0}\n목록: {1}', helpOf(tongue)[topic], JSON.stringify(await server.make('choices', { topic }))) // 표를 두 곳에 두지 않는다
    return helpOf(tongue)[topic]
  },
})
