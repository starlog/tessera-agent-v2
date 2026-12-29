import type { TalkServer } from '../protocol/server.ts'
import { BadTool } from './tool.ts'

const known = (table: object, given: string): boolean => {
  const s = given.trim().toLowerCase()
  return !!s && Object.entries(table).some(([key, label]) => key.toLowerCase() === s || [String(label), String(label).split(' · ')[0], String(label).split(': ')[0]].some(x => x?.toLowerCase() === s))
}

/** 목록에 없는 이름이면 승인을 묻지 않고 목록과 함께 돌려보낸다. 어차피 안 될 일에 주인이 단추를 누르지 않게 한다.
 * 목록을 읽지 못하면 그냥 지나간다. 마지막 검사는 서버가 한다
 * tables: 입력의 칸 → 서버 목록의 이름. missing: 빠진 것이 있을 때의 말 */
export async function listed(server: TalkServer, topic: string, tables: Record<string, string>, input: Record<string, string | undefined>, missing: string | null): Promise<void> {
  let lists
  try { lists = await server.make('choices', { topic }, 10_000) } catch { return }
  const all = Object.entries(tables).map(([key, name]) => [key, lists?.[name]] as const)
  if (!all.every(([, t]) => t && typeof t === 'object')) return
  const wrong = all.find(([key, t]) => input[key] !== undefined && !known(t, input[key]))
  if (!missing && !wrong) return
  throw new BadTool(`${missing ?? `없는 ${wrong![0]}입니다: ${input[wrong![0]]!.slice(0, 40)}`}. 아직 하지 않았고 주인에게 묻지도 않았습니다. 목록에서 골라 다시 부르세요: ${JSON.stringify(Object.fromEntries(all))}`)
}

/** 값이 틀려 안 될 일이면 주인에게 묻기 전에 알린다. 서버가 실제로 하기 직전까지 해 본다. 옛 서버이면 그냥 지나간다 */
export async function trial(server: TalkServer, what: 'place' | 'renew' | 'object_edit' | 'say' | 'screenshot' | 'texture_save' | 'motion_make', input: object): Promise<void> {
  const r = await server.make('choices', { topic: 'try', what, input }, 10_000).catch(() => null)
  if (r?.try_error) throw new BadTool(String(r.try_error))
}

/** 되돌릴 것이 없거나 주인이 선 땅에서 할 수 없는 일이면 주인에게 묻기 전에 알린다. 알 수 없으면 그냥 지나간다. 마지막 검사는 서버가 한다 */
export async function undoable(server: TalkServer, what: 'land' | 'object' | 'furnish' | 'decorate' | 'decorate_clear' | 'music' | 'music_off', object?: string): Promise<void> {
  const r = await server.make('choices', { topic: 'undo', what, ...(object && { object }) }, 10_000).catch(() => null)
  if (r?.undo_error) throw new BadTool(String(r.undo_error))
}
