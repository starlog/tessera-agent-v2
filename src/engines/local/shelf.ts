// 작은 모델은 도구가 많으면 헷갈린다. 처음에는 자주 쓰는 것만 보이고 나머지는 묶음으로 감춘다.
// 묶음은 tools_open으로 열거나, 그 묶음의 주제를 help로 읽거나, 그 안의 도구를 부르면 열린다. 감춰진 도구도 부를 수 있고 허락은 똑같이 묻는다
import { ai, type Tongue } from '../../aiwords.ts'
import { GROUPS } from '../../tools/crafthelp.mjs'
import type { ToolInfo, ToolResult } from '../types.ts'
import type { Message } from './speak.ts'

export const OPEN = 'tools_open'

export interface LocalTool extends ToolInfo { call(input: unknown): Promise<ToolResult> }
export type Groups = typeof GROUPS

export function shelf(tools: LocalTool[], messages: Message[] = [], groups: Groups = GROUPS, lang?: Tongue) {
  const have = new Set(tools.map(t => t.name))
  const all = Object.entries(groups).map(([key, g]) => ({ key, ...g, tools: g.tools.filter(n => have.has(n)) })).filter(g => g.tools.length)
  const closed = new Set(all.map(g => g.key)), grouped = new Set(all.flatMap(g => g.tools))

  /** 부른 도구에 맞는 묶음을 연다. 도움말을 읽어 열렸으면 결과에 붙일 말을 준다 */
  function use(name: string, input: unknown): string {
    const { topic, group } = (input ?? {}) as { topic?: string; group?: string }
    let note = ''
    for (const g of all) {
      const read = name === 'help' && g.topics.includes(topic ?? '')
      if (!read && !g.tools.includes(name) && !(name === OPEN && group === g.key)) continue
      if (closed.delete(g.key) && read && g.note) note = g.note
    }
    return note
  }
  for (const m of messages) for (const b of m.content) if (b.type === 'tool_use') use(b.name, b.input) // 이어 하는 대화에서 전에 쓰던 것

  /** 주인의 말 앞의 알림이 도구를 적어 부르라고 하면(붙인 그림의 photo_read) 그 묶음을 미리 연다 */
  function hear(text: string): void {
    for (const g of all) if (closed.has(g.key) && g.tools.some(n => n.startsWith('photo_') && text.includes(n))) closed.delete(g.key)
  }

  const door = (): LocalTool => ({
    name: OPEN,
    about: ai(lang, '도구가 더 있다. 필요한 묶음은 주인에게 묻거나 알리지 않고 바로 연다. 열면 도구 목록에 나온다. {0}', all.filter(g => closed.has(g.key)).map(g => `${g.key}: ${g.about}(${g.tools.join(', ')})`).join(' · ')),
    schema: { type: 'object', properties: { group: { type: 'string', enum: all.map(g => g.key) } }, required: ['group'] },
    async call(input) {
      const g = all.find(x => x.key === (input as { group?: unknown } | null)?.group)
      if (!g) return { content: [{ type: 'text', text: ai(lang, 'group은 {0} 가운데 하나입니다', all.map(x => x.key).join(', ')) }], error: true }
      return { content: [{ type: 'text', text: ai(lang, '열었습니다. 이제 쓸 수 있습니다: {0}{1}', g.tools.join(', '), g.note ? `\n${g.note}` : '') }] }
    },
  })
  return {
    use, hear,
    find: (name: string): LocalTool | undefined => (name === OPEN && all.length ? door() : tools.find(t => t.name === name)),
    /** 지금 모델에게 보일 도구 */
    shown(): LocalTool[] {
      const open = new Set(all.filter(g => !closed.has(g.key)).flatMap(g => g.tools)) // 도구 하나가 여러 묶음에 있을 수 있다
      return [...tools.filter(t => !grouped.has(t.name) || open.has(t.name)), ...(closed.size ? [door()] : [])]
    },
  }
}
export type Shelf = ReturnType<typeof shelf>
