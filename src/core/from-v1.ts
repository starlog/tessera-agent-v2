// v1을 쓰던 사람의 자료를 처음 켤 때 한 번 복사해 온다. v1의 파일은 읽기만 하고 고치지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { loadJson, saveJson } from '../store.ts'
import type { Done } from './history.ts'
import type { TalkRecord } from './talks.ts'

const LOCALS = ['ollama', 'lmstudio'] // v1은 둘을 'local' 하나로 적고 대화도 함께 썼다
const obj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const isTalk = (id: string) => /^[\w-]{1,64}$/.test(id)

/** v1은 '종류 · 모델'로 적었다. 켜지 못한 일에는 사람이 읽는 이름이 적혀 있다 */
function engineOf(model: unknown): string | undefined {
  const s = String(model ?? '').split(' · ')[0]!.toLowerCase().replace(/\s/g, '')
  return ['claude', ...LOCALS].find(k => s.startsWith(k))
}

/** v1의 대화 하나. session: { id: Claude의 세션, left, at }, talk: { n, turns, seen, messages } */
function recordOf(id: string, session: unknown, talk: unknown, saveLocal: (engine: string, messages: unknown[]) => void): TalkRecord | null {
  const s = obj(session) ? session : {}, t = obj(talk) ? talk : {}, r: TalkRecord = { sessions: {}, at: Number(s.at) || 0, n: 0, turns: [], seen: {} }
  if (typeof s.id === 'string' && s.id) r.sessions.claude = s.id
  if (typeof s.left === 'string' && s.left) r.left = s.left
  if (Array.isArray(t.turns)) r.turns = t.turns
    .filter(x => obj(x) && Number.isFinite(x.n) && [x.by, x.asked, x.answer].every(v => typeof v === 'string'))
    .map(x => ({ n: x.n, by: x.by === 'local' ? LOCALS[0]! : x.by, asked: x.asked, answer: x.answer }))
  r.n = Math.max(Number(t.n) || 0, ...r.turns.map(x => x.n))
  if (Number.isFinite(t.seen?.claude)) r.seen.claude = t.seen.claude
  for (const k of LOCALS) {
    if (Number.isFinite(t.seen?.local)) r.seen[k] = t.seen.local
    if (Array.isArray(t.messages) && t.messages.length) { saveLocal(k, t.messages); r.sessions[k] = id }
  }
  return r.left || r.turns.length || Object.keys(r.sessions).length ? r : null
}

/** old: v1의 .tessera, data: v2의 기록 폴더. 끝까지 옮겼을 때만 표시를 남기므로, 도중에 꺼지면 다음에 이어서 한다 */
export function copyFromV1(old: string, data: string, log: (...a: unknown[]) => void): void {
  const mark = path.join(data, 'from-v1.json')
  if (fs.existsSync(mark)) return
  function read(name: string): unknown {
    const f = path.join(old, name)
    if (!fs.existsSync(f)) return undefined
    const v = loadJson(f)
    if (v === undefined) log(`v1의 ${name}을 읽을 수 없어 옮기지 않았습니다`)
    return v
  }
  const sessions = read('sessions.json'), known = obj(sessions) ? sessions : {}, dir = path.join(old, 'talks')
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)) : []
  let talks = 0
  for (const id of new Set([...Object.keys(known), ...files])) {
    const to = path.join(data, 'talks', `${id}.json`)
    if (!isTalk(id) || fs.existsSync(to)) continue // v2에서 이미 이어 간 대화는 덮지 않는다
    const r = recordOf(id, Object.hasOwn(known, id) ? known[id] : undefined, files.includes(id) ? read(`talks/${id}.json`) : undefined,
      (engine, messages) => saveJson(path.join(data, 'engines', engine, `${id}.json`), messages))
    if (r) { saveJson(to, r); talks++ }
  }

  const powers = read('powers.json'), ours = path.join(data, 'powers.json'), folders = obj(powers) ? Object.keys(powers).length : 0
  if (folders && !fs.existsSync(ours)) saveJson(ours, powers)

  const past = read('history.json'), file = path.join(data, 'history.json'), now = loadJson(file)
  const done = (Array.isArray(past) ? past : []).flatMap((x): Done[] => {
    const engine = obj(x) ? engineOf(x.model) : undefined
    if (!engine) return []
    const { model, ...rest } = x, name = String(model).split(' · ')[1]
    return [{ ...rest, engine, ...(name && name !== '기본' && { model: name }) } as Done]
  })
  const lost = Array.isArray(past) ? past.length - done.length : 0
  if (lost) log(`v1의 일한 기록 ${lost}개는 어느 AI의 것인지 알 수 없어 옮기지 않았습니다`)
  if (done.length) {
    const mine: Done[] = Array.isArray(now) ? now : [], has = new Set(mine.map(x => `${x.at}:${x.talk}`))
    saveJson(file, [...done.filter(x => !has.has(`${x.at}:${x.talk}`)), ...mine].sort((a, b) => a.at - b.at))
  }
  saveJson(mark, { at: Date.now(), talks })
  if (talks || folders || done.length) log(`v1의 자료를 복사했습니다: 대화 ${talks}개, 권한을 준 폴더 ${folders}개, 일한 기록 ${done.length}개. v1의 파일은 그대로 있습니다`)
}
