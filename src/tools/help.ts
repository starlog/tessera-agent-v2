import { obj, opt, pick, str } from '../schema.ts'
import { HELP, helpOf, LISTS, SCRIPT_TOPICS, scriptPart } from './crafthelp.mjs'
import { tool } from './tool.ts'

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
    if (SCRIPT_TOPICS.includes(topic)) return scriptPart(await server.make('script', find === undefined ? {} : { find }), topic, tongue)
    if (LISTS.includes(topic)) return ai('{0}\n목록: {1}', helpOf(tongue)[topic], JSON.stringify(await server.make('choices', { topic }))) // 표를 두 곳에 두지 않는다
    return helpOf(tongue)[topic]
  },
})
