import { redact } from '../policy/redact.ts'
import { num, obj, opt, str, yes } from '../schema.ts'
import { tool } from './tool.ts'

export default tool({
  name: 'remind',
  about: '때가 되면 주인에게 알린다. 비우면 목록. help의 remind',
  input: obj({ text: opt(str()), minutes: opt(num('몇 분 뒤')), at: opt(str('09:00이나 2026-01-31 09:00')), ripe: opt(yes('모두 자라면')), cancel: opt(str('지울 알림의 id')) }),
  rule: 'allow',
  title: '알림 맞추기',
  doing: '알림을 맞추고 있어요',
  run: ({ text, ...rest }, { server }) => server.make('remind', { ...rest, ...(text !== undefined && { text: redact(text) }) }),
})
